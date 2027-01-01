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
try { db.prepare("ALTER TABLE permissions_config ADD COLUMN dashboard_users TEXT DEFAULT '[]'").run(); } catch (_) { /* déjà là */ }

const permissionCache = new Map();
const clearPermissionCache = () => permissionCache.clear();
const parseIds = value => { try { const list = JSON.parse(value || '[]'); return Array.isArray(list) ? list.map(String) : []; } catch (_) { return []; } };

/** { native, delegated } ou null si le bot ne répond pas. */
async function getAccess(userId, guildId) {
  const key = `${userId}:${guildId}`;
  const cached = permissionCache.get(key);
  if (cached && cached.until > Date.now()) return cached.access;

  const res = await fetch(botApi(`/guilds/${guildId}/member-permissions/${userId}`), { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!res) return null;
  if (res.status === 404) return { native: false, delegated: false };
  if (!res.ok) return null;
  const perms = await res.json().catch(() => null);
  if (!perms) return null;

  // Propriétaire, Administrateur ou Gérer le serveur : accès complet
  const native = Boolean(perms.isOwner || perms.hasAdministrator || perms.hasManageGuild);
  let delegated = false;
  if (!native && perms.found) {
    const config = getPermissionsConfig(guildId);
    const roles = parseIds(config.dashboard_roles);
    delegated = parseIds(config.dashboard_users).includes(String(userId)) || (perms.roleIds || []).some(id => roles.includes(id));
  }
  const access = { native, delegated };
  if (permissionCache.size > 2000) permissionCache.clear();
  permissionCache.set(key, { access, until: Date.now() + PERMISSION_CACHE_MS });
  return access;
}

/** true / false, ou null si le bot ne répond pas. */
async function canManageGuild(userId, guildId) {
  const access = await getAccess(userId, guildId);
  return access && (access.native || access.delegated);
}

const PUBLIC_API = [
  /^\/user$/, /^\/log-error$/, /^\/auth\/link$/, /^\/verify-age\//,
  /^\/form\//, /^\/google-forms\/webhook$/, /^\/map-image$/
];
const LOGIN_ONLY_API = [/^\/guilds$/, /^\/selected-guild$/, /^\/server-tags$/, /^\/bot\/server-tags$/];
// Réglages communs à tous les serveurs : réservables au propriétaire du bot via DASHBOARD_OWNER_IDS
// Qui a accès au dashboard et aux commandes : jamais modifiable par un accès délégué
const NATIVE_ONLY_API = [/^\/access$/, /^\/config\/permissions$/];
const BOT_WIDE_API = [/^\/config\/ai(?:\/|$)/, /^\/backup(?:\/|$)/, /^\/bot\/global-avatar$/];
const GUILD_IN_PATH = /^\/(?:bot\/(?:custom-commands|word-reactions|server-bot-profile)|shop-items)(?:\/settings)?\/(\d{15,21})(?:\/|$)/;

// Propriétaire principal autorisé à administrer tous les serveurs depuis le dashboard.
 // Une variable d'environnement explicite peut remplacer cette valeur ou ajouter d'autres propriétaires.
const DEFAULT_DASHBOARD_OWNER_IDS = ['943487722738311219'];
const ownerIds = () => {
  const configured = (process.env.DASHBOARD_OWNER_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
  return configured.length ? configured : DEFAULT_DASHBOARD_OWNER_IDS;
};
const isBotOwner = userId => ownerIds().includes(String(userId));
const matches = (list, path) => list.some(re => re.test(path));

/** À monter sur /api, après la session et la lecture du corps, avant toutes les routes. */
async function requireDashboardAccess(req, res, next) {
  try {
    // Express ignore la casse et le « / » final : on compare comme lui.
    const path = req.path.toLowerCase().replace(/\/+$/, '') || '/';
    if (matches(PUBLIC_API, path)) return next();

    const user = req.session?.user;
    if (!user?.id) return res.status(401).json({ error: 'Connexion requise.' });
    // Le propriétaire du bot dispose de tous les droits dashboard sur tous les serveurs.
    // L'authentification Discord reste obligatoire : ce raccourci ne contourne jamais la connexion.
    if (isBotOwner(user.id)) return next();

    if (matches(BOT_WIDE_API, path)) {
      return res.status(403).json({ error: 'Réglage réservé au propriétaire du bot.' });
    }

    if (matches(LOGIN_ONLY_API, path)) return next();

    const requested = [
      req.query?.guildId, req.query?.guild, req.body?.guildId, req.body?.guild, (path.match(GUILD_IN_PATH) || [])[1]
    ].filter(Boolean);
    if (path === '/select-guild' && !requested.length) return next();
    if (!requested.length && req.session.selectedGuild) requested.push(req.session.selectedGuild);
    if (!requested.length) return res.status(400).json({ error: 'Aucun serveur sélectionné.' });

    for (const guildId of new Set(requested)) {
      if (typeof guildId !== 'string' || !SNOWFLAKE.test(guildId)) return res.status(400).json({ error: 'Serveur invalide.' });
      const access = await getAccess(user.id, guildId);
      if (access === null) return res.status(503).json({ error: 'Le bot ne répond pas, réessayez dans un instant.' });
      if (!access.native && !access.delegated) return res.status(403).json({ error: 'Vous n\'avez pas le droit de configurer ce serveur.' });
      if (!access.native && req.method !== 'GET' && matches(NATIVE_ONLY_API, path)) {
        return res.status(403).json({ error: 'Seuls le propriétaire et les administrateurs peuvent changer les accès.' });
      }
    }

    next();
  } catch (error) {
    console.error('[Dashboard] Erreur de contrôle d\'accès :', error);
    res.status(500).json({ error: 'Contrôle d\'accès impossible.' });
  }
}

/** Ne garde que les serveurs que l'utilisateur peut configurer. */
async function filterManageableGuilds(userId, guilds) {
  if (isBotOwner(userId)) return guilds;
  const allowed = await Promise.all(guilds.map(g => canManageGuild(userId, g.id)));
  return guilds.filter((_, i) => allowed[i]);
}

/** Les clés ne quittent jamais le serveur en clair (une instance Ollama est une simple adresse). */
function maskAiKey(key) {
  if (key.provider === 'ollama') return key;
  const value = String(key.api_key || '');
  return { ...key, api_key: value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : '••••' };
}

module.exports = { createLoginLink, consumeLoginLink, canManageGuild, getAccess, clearPermissionCache, parseIds, isBotOwner, requireDashboardAccess, filterManageableGuilds, maskAiKey };
