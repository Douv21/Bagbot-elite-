/**
 * Accès au dashboard : connexion obligatoire et droits vérifiés en direct auprès du bot.
 * Peuvent configurer un serveur : son propriétaire, les membres « Administrateur » ou
 * « Gérer le serveur », et les rôles choisis dans « Accès au dashboard ».
 */
const crypto = require('crypto');
const { db, getPermissionsConfig } = require('../database/db');

const LINK_TTL_MS = 10 * 60 * 1000;
const PERMISSION_CACHE_MS = 30 * 1000;
const SNOWFLAKE = /^\d{15,21}$/;

const botApi = path => `http://127.0.0.1:${process.env.BOT_API_PORT || 49605}${path}`;

// ─── Liens de connexion à usage unique (/dashboard) ─────────────────────────
db.prepare(`
  CREATE TABLE IF NOT EXISTS dashboard_login_links (
    token_hash TEXT PRIMARY KEY,
    user_json TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )
`).run();

const hashToken = token => crypto.createHash('sha256').update(String(token)).digest('hex');

function createLoginLink(baseUrl, user) {
  const token = crypto.randomBytes(32).toString('hex');
  const profile = { id: user.id, username: user.username, global_name: user.globalName || user.username, avatar: user.avatar || null };
  db.prepare('DELETE FROM dashboard_login_links WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO dashboard_login_links (token_hash, user_json, expires_at) VALUES (?, ?, ?)')
    .run(hashToken(token), JSON.stringify(profile), Date.now() + LINK_TTL_MS);
  // Après « # », le jeton n'est jamais envoyé dans l'adresse, donc absent des journaux.
  return `${baseUrl.replace(/\/+$/, '')}/connexion.html#${token}`;
}

function consumeLoginLink(token) {
  const hash = hashToken(token);
  const row = db.prepare('SELECT * FROM dashboard_login_links WHERE token_hash = ?').get(hash);
  if (!row) return null;
  db.prepare('DELETE FROM dashboard_login_links WHERE token_hash = ?').run(hash);
  return row.expires_at >= Date.now() ? JSON.parse(row.user_json) : null;
}

// ─── Droits ─────────────────────────────────────────────────────────────────
const permissionCache = new Map();

/** true / false, ou null si le bot ne répond pas. */
async function canManageGuild(userId, guildId) {
  const key = `${userId}:${guildId}`;
  const cached = permissionCache.get(key);
  if (cached && cached.until > Date.now()) return cached.allowed;

  const res = await fetch(botApi(`/guilds/${guildId}/member-permissions/${userId}`), { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!res) return null;
  if (res.status === 404) return false;
  if (!res.ok) return null;
  const perms = await res.json().catch(() => null);
  if (!perms) return null;

  let allowed = Boolean(perms.isOwner || perms.hasAdministrator || perms.hasManageGuild);
  if (!allowed && perms.found) {
    let dashboardRoles = [];
    try { dashboardRoles = JSON.parse(getPermissionsConfig(guildId).dashboard_roles || '[]'); } catch (_) {}
    allowed = Array.isArray(dashboardRoles) && (perms.roleIds || []).some(id => dashboardRoles.includes(id));
  }
  if (permissionCache.size > 2000) permissionCache.clear();
  permissionCache.set(key, { allowed, until: Date.now() + PERMISSION_CACHE_MS });
  return allowed;
}

const PUBLIC_API = [
  /^\/user$/, /^\/log-error$/, /^\/auth\/link$/, /^\/verify-age\//,
  /^\/form\//, /^\/google-forms\/webhook$/, /^\/map-image$/
];
const LOGIN_ONLY_API = [/^\/guilds$/, /^\/selected-guild$/, /^\/server-tags$/, /^\/bot\/server-tags$/];
// Réglages communs à tous les serveurs : réservables au propriétaire du bot via DASHBOARD_OWNER_IDS
const BOT_WIDE_API = [/^\/config\/ai\/keys\//, /^\/bot\/global-avatar$/];
const GUILD_IN_PATH = /^\/(?:bot\/(?:custom-commands|word-reactions|server-bot-profile)|shop-items)(?:\/settings)?\/(\d{15,21})(?:\/|$)/;

const ownerIds = () => (process.env.DASHBOARD_OWNER_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
const matches = (list, path) => list.some(re => re.test(path));

/** À monter sur /api, après la session et la lecture du corps, avant toutes les routes. */
async function requireDashboardAccess(req, res, next) {
  try {
    // Express ignore la casse et le « / » final : on compare comme lui.
    const path = req.path.toLowerCase().replace(/\/+$/, '') || '/';
    if (matches(PUBLIC_API, path)) return next();

    const user = req.session?.user;
    if (!user?.id) return res.status(401).json({ error: 'Connexion requise.' });
    if (matches(LOGIN_ONLY_API, path)) return next();

    const requested = [
      req.query?.guildId, req.query?.guild, req.body?.guildId, req.body?.guild, (path.match(GUILD_IN_PATH) || [])[1]
    ].filter(Boolean);
    if (path === '/select-guild' && !requested.length) return next();
    if (!requested.length && req.session.selectedGuild) requested.push(req.session.selectedGuild);
    if (!requested.length) return res.status(400).json({ error: 'Aucun serveur sélectionné.' });

    for (const guildId of new Set(requested)) {
      if (typeof guildId !== 'string' || !SNOWFLAKE.test(guildId)) return res.status(400).json({ error: 'Serveur invalide.' });
      const allowed = await canManageGuild(user.id, guildId);
      if (allowed === null) return res.status(503).json({ error: 'Le bot ne répond pas, réessayez dans un instant.' });
      if (!allowed) return res.status(403).json({ error: 'Vous n\'avez pas le droit de configurer ce serveur.' });
    }

    const owners = ownerIds();
    if (owners.length && matches(BOT_WIDE_API, path) && !owners.includes(user.id)) {
      return res.status(403).json({ error: 'Réglage réservé au propriétaire du bot.' });
    }
    next();
  } catch (error) {
    console.error('[Dashboard] Erreur de contrôle d\'accès :', error);
    res.status(500).json({ error: 'Contrôle d\'accès impossible.' });
  }
}

/** Ne garde que les serveurs que l'utilisateur peut configurer. */
async function filterManageableGuilds(userId, guilds) {
  const allowed = await Promise.all(guilds.map(g => canManageGuild(userId, g.id)));
  return guilds.filter((_, i) => allowed[i]);
}

/** Les clés ne quittent jamais le serveur en clair (une instance Ollama est une simple adresse). */
function maskAiKey(key) {
  if (key.provider === 'ollama') return key;
  const value = String(key.api_key || '');
  return { ...key, api_key: value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : '••••' };
}

module.exports = { createLoginLink, consumeLoginLink, canManageGuild, requireDashboardAccess, filterManageableGuilds, maskAiKey };
