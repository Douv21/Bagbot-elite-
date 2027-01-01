require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const { PermissionFlagsBits, EmbedBuilder } = require('discord.js');
// Dashboard 2 tourne comme un processus séparé du bot : il n'a pas accès au vrai client
// Discord.js. Toutes les opérations qui ont besoin de données/actions live (guilds, salons,
// membres, envoi de messages...) passent par le pont HTTP exposé par le bot (voir apiApp
// dans src/index.js), via la fonction utilitaire ci-dessous.
async function sendTicketPanelViaBot(panelId, force = false) {
  const botApiPort = process.env.BOT_API_PORT || 49605;
  const res = await fetch(`http://127.0.0.1:${botApiPort}/bot/tickets/panel/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ panelId, force })
  }).catch(() => null);
  if (!res) return { success: false, error: "Le bot n'est pas joignable" };
  return res.json().catch(() => ({ success: false, error: 'Réponse invalide du bot' }));
}
const { 
  db, 
  getAllActionGifs, 
  addActionGif, 
  deleteActionGif, 
  getAutomodConfig, 
  updateAutomodConfig,
  getAutoroleEmbeds,
  getAutoroleOptions,
  addAutoroleEmbed,
  addAutoroleOption,
  deleteAutoroleEmbed,
  getAutorolesOnJoin,
  addAutoroleOnJoin,
  deleteAutoroleOnJoin,
  getAutorolesOnRole,
  addAutoroleOnRole,
  deleteAutoroleOnRole,
  getCountingChannels,
  getCountingChannel,
  addCountingChannel,
  updateCountingChannel,
  deleteCountingChannel,
  getKarmaConfig,
  updateKarmaConfig,
  resetGuildKarma,
  getUnlimitedForums,
  updateUnlimitedForums,
  getActionVeriteItems,
  addActionVeriteItem,
  deleteActionVeriteItem,
  getActionVeriteConfig,
  updateActionVeriteConfig,
  getTicketPanels,
  getTicketPanelById,
  addTicketPanel,
  updateTicketPanelById,
  deleteTicketPanel,
  getTicketOptions,
  addTicketOption,
  deleteTicketOption,
  getAutoThreadChannels,
  updateAutoThreadChannels,
  getAiKeys,
  addAiKey,
  updateAiKey,
  deleteAiKey,
  getAiConfig,
  updateAiConfig,
  getEventDropConfig,
  updateEventDropConfig
} = require('./database/db');
const { checkRequiredRoles, applySavedMenuSettings } = require('./utils/roleRules');
const { requireDashboardAccess, consumeLoginLink, filterManageableGuilds, maskAiKey, isBotOwner } = require('./utils/dashboardAuth');
const { resetEventDrops } = require('./utils/eventLeaderboardManager');

const app = express();
const configuredPort = Number(process.env.DASHBOARD2_PORT || 49604);
// 49602 est réservé à la passerelle MCP HTTPS et 49603 au monitoring du minage.
// Si une ancienne configuration .env utilise l'un de ces ports, le dashboard bascule sur 49604.
const RESERVED_DASHBOARD_PORTS = new Set([49602, 49603]);
const PORT = RESERVED_DASHBOARD_PORTS.has(configuredPort) ? 49604 : configuredPort;
if (RESERVED_DASHBOARD_PORTS.has(configuredPort)) {
  console.warn(`[Dashboard2] DASHBOARD2_PORT=${configuredPort} est réservé ; écoute autonome déplacée sur 49604.`);
}

// Trust proxy (pour HTTPS/Nginx)
app.set('trust proxy', 1);

// Configuration de Multer pour le téléversement de fichiers
const multer = require('multer');
const fs = require('fs');

const uploadsDir = path.join(__dirname, '../public/uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const IMAGE_EXTENSIONS = { 'image/png': ['.png'], 'image/jpeg': ['.jpg', '.jpeg'], 'image/gif': ['.gif'], 'image/webp': ['.webp'] };
const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const accepted = (IMAGE_EXTENSIONS[file.mimetype] || []).includes(extension);
    cb(accepted ? null : new Error('Format refusé : utilisez une image PNG, JPG, GIF ou WebP.'), accepted);
  }
});
const receiveImage = (req, res, next) => upload.single('file')(req, res, err => {
  if (!err) return next();
  res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Image trop lourde (25 Mo maximum).' : err.message });
});

// Route générique pour téléverser des fichiers
// Persistent SQLite Session Store pour express-session
db.exec(`
  CREATE TABLE IF NOT EXISTS user_sessions (
    sid TEXT PRIMARY KEY,
    sess TEXT NOT NULL,
    expired INTEGER NOT NULL
  )
`);

class SQLiteSessionStore extends session.Store {
  constructor() {
    super();
    this.getStmt = db.prepare('SELECT sess FROM user_sessions WHERE sid = ? AND expired > ?');
    this.setStmt = db.prepare(`
      INSERT INTO user_sessions (sid, sess, expired) VALUES (?, ?, ?)
      ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expired = excluded.expired
    `);
    this.destroyStmt = db.prepare('DELETE FROM user_sessions WHERE sid = ?');
  }

  get(sid, callback) {
    try {
      const row = this.getStmt.get(sid, Date.now());
      if (!row) return callback(null, null);
      const data = JSON.parse(row.sess);
      callback(null, data);
    } catch (err) {
      callback(err);
    }
  }

  set(sid, sess, callback) {
    try {
      const maxAge = sess && sess.cookie && sess.cookie.maxAge ? sess.cookie.maxAge : 30 * 24 * 60 * 60 * 1000;
      const expired = Date.now() + maxAge;
      const sessStr = JSON.stringify(sess);
      this.setStmt.run(sid, sessStr, expired);
      if (callback) callback(null);
    } catch (err) {
      if (callback) callback(err);
    }
  }

  destroy(sid, callback) {
    try {
      this.destroyStmt.run(sid);
      if (callback) callback(null);
    } catch (err) {
      if (callback) callback(err);
    }
  }
}

// Middleware Session
const isHttps = process.env.HTTPS_PROXY === 'true';
app.use(session({
  store: new SQLiteSessionStore(),
  secret: process.env.SESSION_SECRET || 'bagbot-elite-secret-key-change-in-production',
  resave: true,
  saveUninitialized: true,
  cookie: { 
    secure: false,
    maxAge: 30 * 24 * 60 * 60 * 1000,
    sameSite: 'lax',
    httpOnly: true
  },
  name: 'bagbot-elite.sid'
}));

// Body parsers
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Middlewares
app.use((req, res, next) => {
  // Seul le dashboard lui-même (même machine, quel que soit le port) peut lire l'API avec la session.
  let originHost = null;
  try { originHost = new URL(req.headers.origin).hostname; } catch (_) {}
  if (originHost && originHost === req.hostname) {
    res.header('Access-Control-Allow-Origin', req.headers.origin);
    res.header('Access-Control-Allow-Credentials', 'true');
  }
  res.header('Vary', 'Origin');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use('/api', requireDashboardAccess);

// Chaque réglage enregistré avec succès est signalé au bot, qui le note dans les logs de configuration (page et auteur, jamais les valeurs)
app.use('/api', (req, res, next) => {
  if (!['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) return next();
  const route = req.path;
  res.on('finish', () => {
    const userId = req.session?.user?.id, guildId = getReqGuildId(req);
    if (res.statusCode >= 300 || !userId || !guildId) return;
    fetch(`http://127.0.0.1:${process.env.BOT_API_PORT || 49605}/bot/log-config`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guildId, userId, path: route }), signal: AbortSignal.timeout(5000)
    }).catch(() => null);
  });
  next();
});

// Connexion par le lien personnel que donne la commande /dashboard
app.post('/api/auth/link', (req, res) => {
  const user = consumeLoginLink((req.body || {}).token);
  if (!user) return res.status(401).json({ error: 'Ce lien a expiré ou a déjà servi. Relancez /dashboard sur Discord.' });
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: 'Connexion impossible, réessayez.' });
    req.session.user = user;
    req.session.save(saveErr => (saveErr ? res.status(500).json({ error: 'Connexion impossible, réessayez.' }) : res.json({ success: true })));
  });
});

app.post('/api/upload', receiveImage, (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Aucun fichier téléversé' });
    }
    const fileUrl = `/uploads/${req.file.filename}`;
    res.json({ success: true, url: fileUrl });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

function getReqGuildId(req) {
  return (req.query && req.query.guildId) || (req.body && req.body.guildId) || (req.session && req.session.selectedGuild) || null;
}

app.use((req, res, next) => {
  const gId = (req.query && req.query.guildId) || (req.body && req.body.guildId);
  if (gId && req.session) {
    req.session.selectedGuild = gId;
  }
  next();
});

app.use((req, res, next) => {
  console.log(`[HTTP] ${req.method} ${req.url}`);
  next();
});
// Désactiver la mise en cache globale (HTML, JS, CSS, APIs)
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private, max-age=0');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

app.use('/echecs', express.static(path.join(__dirname, 'assets/echecs'))); // GIFs d'échec fournis, pour l'aperçu
app.use('/uploads', express.static(path.join(__dirname, '../public/uploads'), {
  setHeaders: res => res.setHeader('X-Content-Type-Options', 'nosniff')
}));

app.use(express.static(path.join(__dirname, '../public2'), {
  etag: false,
  lastModified: false,
  setHeaders: (res, filepath) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
  }
}));

app.get('/verify-age.html', (req, res) => {
  res.sendFile(path.join(__dirname, '../public2/verify-age.html'));
});

app.get('/verify-age', (req, res) => {
  res.sendFile(path.join(__dirname, '../public2/verify-age.html'));
});

app.get('/form.html', (req, res) => {
  res.sendFile(path.join(__dirname, '../public2/form.html'));
});

app.get('/form', (req, res) => {
  res.sendFile(path.join(__dirname, '../public2/form.html'));
});

// Route principale
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public2/index.html'));
});

// Fonction pour générer le redirect_uri de manière dynamique
const getRedirectUri = (req) => {
  const protocol = req.protocol;
  const host = req.get('host');
  return `${protocol}://${host}/callback`;
};

// Route de connexion Discord OAuth2 (supports port delegation)
app.get('/login', (req, res) => {
  if (req.query.port) {
    req.session.targetPort = req.query.port;
  }
  const clientId = process.env.DISCORD_CLIENT_ID || '1523016917588115566';
  const redirectUri = encodeURIComponent(getRedirectUri(req));
  const scope = encodeURIComponent('identify guilds guilds.members.read');
  res.redirect(`https://discord.com/api/oauth2/authorize?client_id=${clientId}&redirect_uri=${redirectUri}&response_type=code&scope=${scope}`);
});

// Callback Discord OAuth2
app.get('/callback', async (req, res) => {
  const code = req.query.code;
  console.log(`[/callback] Code reçu de Discord: ${code ? 'oui' : 'non'}`);
  if (!code) {
    return res.redirect('/?error=no_code');
  }

  const redirectUri = getRedirectUri(req);
  console.log(`[/callback] Redirect URI calculée: ${redirectUri}`);

  try {
    const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID || '1523016917588115566',
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code: code,
        redirect_uri: redirectUri,
      }),
    });

    const tokenData = await tokenResponse.json();
    if (tokenData.error) {
      console.error('[/callback] Erreur récupération token Discord:', tokenData);
      throw new Error(tokenData.error);
    }

    // Récupérer les infos utilisateur
    const userResponse = await fetch('https://discord.com/api/users/@me', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
      },
    });
    const userData = await userResponse.json();
    console.log(`[/callback] Utilisateur Discord identifié: ${userData.username} (${userData.id})`);

    // Récupérer les serveurs de l'utilisateur
    const guildsResponse = await fetch('https://discord.com/api/users/@me/guilds', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
      },
    });
    const guildsData = await guildsResponse.json();
    console.log(`[/callback] Récupéré ${guildsData.length} serveurs pour l'utilisateur.`);

    // Sauvegarder en session
    req.session.user = {
      id: userData.id,
      username: userData.username,
      global_name: userData.global_name || userData.username,
      discriminator: userData.discriminator,
      avatar: userData.avatar,
      accessToken: tokenData.access_token,
      guilds: guildsData
    };

    req.session.save((err) => {
      if (err) {
        console.error('[/callback] Erreur sauvegarde session:', err);
        return res.redirect('/?error=session_error');
      }
      console.log(`[/callback] Session enregistrée pour ${userData.username}`);
      const tPort = req.session.targetPort;
      delete req.session.targetPort;
      if (tPort === '49602') {
        return res.redirect(`${req.protocol}://${req.get('host') || req.hostname}/?auth_success=1`);
      }
      res.redirect('/');
    });
  } catch (error) {
    console.error('[/callback] Erreur OAuth2 globale:', error);
    res.redirect('/?error=oauth_failed');
  }
});

// Déconnexion
app.get('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) console.error('Erreur destruction session:', err);
    res.clearCookie('bagbot-elite.sid');
    res.redirect('/login');
  });
});


app.post('/api/log-error', (req, res) => {
  console.error('❌ [CLIENT-SIDE ERROR]', req.body);
  res.sendStatus(200);
});

// API pour obtenir l'utilisateur connecté
app.get('/api/user', (req, res) => {
  console.log(`[/api/user] Vérification auth. Session user existante: ${req.session.user ? req.session.user.username : 'non'}`);
  if (req.session.user) {
    const u = req.session.user;
    let avatarUrl = 'https://cdn.discordapp.com/embed/avatars/0.png';
    if (u.avatar) {
      avatarUrl = `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png`;
    } else if (u.id) {
      avatarUrl = `https://cdn.discordapp.com/embed/avatars/${(BigInt(u.id) >> 22n) % 5n}.png`;
    }

    res.json({ 
      authenticated: true, 
      user: {
        id: u.id,
        username: u.username,
        global_name: u.global_name || u.username,
        avatar: u.avatar,
        avatar_url: avatarUrl,
        guilds: u.guilds,
        isBotOwner: isBotOwner(u.id)
      }
    });
  } else {
    res.json({ authenticated: false });
  }
});


// API pour obtenir les serveurs (filtrés avec NOMS et LOGOS ultra-frais du bot)
app.get('/api/guilds', async (req, res) => {
  try {
    const botApiPort = process.env.BOT_API_PORT || 49605;
    const botGuildsResponse = await fetch(`http://127.0.0.1:${botApiPort}/guilds`).catch(() => null);

    let botGuilds = [];
    if (botGuildsResponse && botGuildsResponse.ok) {
      botGuilds = await botGuildsResponse.json();
    }

    res.json(await filterManageableGuilds(req.session.user.id, botGuilds));
  } catch (error) {
    console.error('Error filtering guilds:', error);
    res.json([]);
  }
});


app.get('/api/server-tags', async (req, res) => {
  try {
    const botApiPort = process.env.BOT_API_PORT || 49605;
    const botResponse = await fetch(`http://127.0.0.1:${botApiPort}/server-tags`).catch(() => null);
    if (botResponse && botResponse.ok) {
      const data = await botResponse.json();
      const manageable = await filterManageableGuilds(req.session.user.id, (data.tags || []).map(tag => ({ id: tag.guildId })));
      const allowedIds = new Set(manageable.map(guild => String(guild.id)));
      return res.json({ ...data, tags: (data.tags || []).filter(tag => allowedIds.has(String(tag.guildId))) });
    }
    const tagsMap = [];
    if (client && client.guilds && client.guilds.cache) {
      for (const [, g] of client.guilds.cache) {
        const tag = (g.clan && g.clan.tag) ? g.clan.tag : g.name;
        tagsMap.push({ guildId: g.id, guildName: g.name, tag });
      }
    }
    const manageable = await filterManageableGuilds(req.session.user.id, tagsMap.map(tag => ({ id: tag.guildId })));
    const allowedIds = new Set(manageable.map(guild => String(guild.id)));
    res.json({ success: true, tags: tagsMap.filter(tag => allowedIds.has(String(tag.guildId))) });
  } catch (error) {
    console.error('Error fetching server tags:', error);
    res.json({ success: false, tags: [] });
  }
});

app.get('/api/bot/server-tags', async (req, res) => {
  try {
    const botApiPort = process.env.BOT_API_PORT || 49605;
    const botResponse = await fetch(`http://127.0.0.1:${botApiPort}/server-tags`).catch(() => null);
    if (botResponse && botResponse.ok) {
      const data = await botResponse.json();
      const manageable = await filterManageableGuilds(req.session.user.id, (data.tags || []).map(tag => ({ id: tag.guildId })));
      const allowedIds = new Set(manageable.map(guild => String(guild.id)));
      return res.json({ ...data, tags: (data.tags || []).filter(tag => allowedIds.has(String(tag.guildId))) });
    }
    res.json({ success: false, tags: [] });
  } catch (error) {
    res.json({ success: false, tags: [] });
  }
});

// API pour sélectionner un serveur
app.post('/api/select-guild', (req, res) => {
  const { guildId } = req.body || {};
  if (req.session && req.session.user) {
    if (!guildId) {
      req.session.selectedGuild = null;
      return req.session.save(() => res.json({ success: true }));
    }

    req.session.selectedGuild = guildId;
    req.session.save((err) => {
      if (err) console.error('Erreur sauvegarde session select-guild:', err);
      res.json({ success: true, guildId });
    });
  } else {
    res.status(401).json({ error: 'Not authenticated' });
  }
});

function getReqGuildId(req) {
  return (req.query && req.query.guildId) || (req.body && req.body.guildId) || (req.session && req.session.selectedGuild) || null;
}

app.use((req, res, next) => {
  const gId = (req.query && req.query.guildId) || (req.body && req.body.guildId);
  if (gId && req.session) {
    req.session.selectedGuild = gId;
  }
  next();
});

// API pour obtenir le serveur sélectionné
app.get('/api/selected-guild', (req, res) => {
  if (req.session.selectedGuild) {
    res.json({ guildId: req.session.selectedGuild });
  } else {
    res.json({ guildId: null });
  }
});

// API pour obtenir les salons (via le bot)
app.get('/api/channels', async (req, res) => {
  try {
    const guildId = (req.query && req.query.guildId) || (req.session && req.session.selectedGuild);
    if (!guildId) {
      return res.json([]);
    }
    const botApiPort = process.env.BOT_API_PORT || 49605;
    const response = await fetch(`http://127.0.0.1:${botApiPort}/guilds/${guildId}/channels`).catch(() => null);
    if (response && response.ok) {
      const channels = await response.json();
      res.json(channels);
    } else {
      res.json([]);
    }
  } catch (error) {
    console.error('Erreur chargement channels:', error);
    res.json([]);
  }
});

// API pour obtenir les rôles (via le bot)
app.get('/api/roles', async (req, res) => {
  try {
    const guildId = (req.query && req.query.guildId) || (req.session && req.session.selectedGuild);
    if (!guildId) {
      return res.json([]);
    }
    const botApiPort = process.env.BOT_API_PORT || 49605;
    const response = await fetch(`http://127.0.0.1:${botApiPort}/guilds/${guildId}/roles`).catch(() => null);
    if (response && response.ok) {
      const roles = await response.json();
      res.json(roles);
    } else {
      res.json([]);
    }
  } catch (error) {
    console.error('Erreur chargement roles:', error);
    res.json([]);
  }
});

// API pour obtenir les émojis du serveur (via le bot)
app.get('/api/emojis', async (req, res) => {
  try {
    const guildId = (req.query && req.query.guildId) || (req.session && req.session.selectedGuild);
    if (!guildId) {
      return res.json([]);
    }
    const botApiPort = process.env.BOT_API_PORT || 49605;
    const response = await fetch(`http://127.0.0.1:${botApiPort}/guilds/${guildId}/emojis`).catch(() => null);
    if (response && response.ok) {
      const emojis = await response.json();
      res.json(emojis);
    } else {
      res.json([]);
    }
  } catch (error) {
    console.error('Erreur chargement emojis:', error);
    res.json([]);
  }
});

// API pour obtenir les membres (via le bot)
app.get('/api/members', async (req, res) => {
  try {
    const guildId = (req.query && req.query.guildId) || (req.body && req.body.guildId) || (req.session && req.session.selectedGuild);
    if (!guildId) {
      return res.json([]);
    }
    const botApiPort = process.env.BOT_API_PORT || 49605;
    const response = await fetch(`http://127.0.0.1:${botApiPort}/guilds/${guildId}/members`).catch(() => null);
    if (response && response.ok) {
      const members = await response.json();
      res.json(members);
    } else {
      res.json([]);
    }
  } catch (error) {
    console.error('Erreur chargement membres:', error);
    res.json([]);
  }
});

// Obtenir les informations du bot (nom et avatar réel)
app.get('/api/bot/info', async (req, res) => {
  try {
    const guildId = (req.query && req.query.guildId) || (req.session && req.session.selectedGuild);
    let customLogo = null;
    let customName = null;
    if (guildId) {
      const { getServerBotProfile } = require('./database/db');
      const profile = getServerBotProfile(guildId);
      if (profile) {
        customLogo = profile.custom_logo_url;
        customName = profile.custom_name;
      }
    }

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const response = await fetch(`http://127.0.0.1:${botApiPort}/bot/info`).catch(() => null);
    if (response && response.ok) {
      const data = await response.json();
      if (customLogo) data.avatarURL = customLogo;
      if (customName) data.username = customName;
      res.json(data);
    } else {
      res.json({
        username: customName || 'Bagbot Elite',
        avatarURL: customLogo || 'https://cdn.discordapp.com/embed/avatars/0.png'
      });
    }
  } catch (error) {
    res.json({ username: 'Bagbot Elite', avatarURL: 'https://cdn.discordapp.com/embed/avatars/0.png' });
  }
});

// Changer l'avatar du bot uniquement pour le serveur sélectionné
app.post('/api/bot/avatar', async (req, res) => {
  try {
    const guildId = (req.query && req.query.guildId) || (req.body && req.body.guildId) || (req.session && req.session.selectedGuild);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { avatar_url } = req.body || {};

    const { saveServerBotProfile } = require('./database/db');
    saveServerBotProfile(guildId, avatar_url || null, null);

    try {
      const { client } = require('./index');
      const { updateGuildBotProfileOnDiscord } = require('./utils/helpers');
      await updateGuildBotProfileOnDiscord(client, guildId, null, avatar_url);
    } catch (e) {
      console.error('Erreur updateGuildBotProfileOnDiscord:', e.message);
    }

    res.json({ success: true, avatarURL: avatar_url });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// Changer l'avatar GLOBAL du bot sur l'ensemble de Discord (tous les serveurs)
app.post('/api/bot/global-avatar', async (req, res) => {
  try {
    const { avatar_url } = req.body || {};
    if (!avatar_url) return res.status(400).json({ error: 'URL d\'avatar requise' });

    const { client } = require('./index');
    if (!client || !client.user) return res.status(503).json({ error: 'Bot non connecté sur Discord' });

    let imageBuffer = null;
    if (avatar_url.startsWith('/uploads/')) {
      const absPath = path.join(__dirname, '../public', avatar_url);
      if (fs.existsSync(absPath)) {
        imageBuffer = fs.readFileSync(absPath);
      }
    } else if (avatar_url.startsWith('http://') || avatar_url.startsWith('https://')) {
      const response = await fetch(avatar_url).catch(() => null);
      if (response && response.ok) {
        const arrayBuffer = await response.arrayBuffer();
        imageBuffer = Buffer.from(arrayBuffer);
      }
    }

    if (!imageBuffer) {
      return res.status(400).json({ error: 'Impossible de lire le fichier image' });
    }

    await client.user.setAvatar(imageBuffer);
    res.json({ success: true, avatarURL: client.user.displayAvatarURL({ dynamic: true }) });
  } catch (error) {
    console.error('Erreur global avatar:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// --- API DE CONFIGURATION SQLITE ---

// 1. Obtenir toute la configuration d'un serveur
app.get('/api/config', (req, res) => {
  try {
    const guildId = (req.query && req.query.guildId) || (req.body && req.body.guildId) || (req.session && req.session.selectedGuild);
    if (!guildId) {
      return res.status(400).json({ error: 'No guild selected' });
    }

    // Bienvenue & Départ
    let welcomeLeave = db.prepare('SELECT * FROM welcome_leave WHERE guild_id = ?').get(guildId);
    if (!welcomeLeave) {
      welcomeLeave = {
        welcome_channel: null,
        leave_channel: null,
        welcome_title: '👋 Bienvenue',
        welcome_desc: 'Bienvenue {user} sur le serveur !',
        welcome_color: '#00FF00',
        welcome_thumbnail: 1,
        welcome_image: null,
        welcome_author_name: null,
        welcome_author_icon: null,
        welcome_footer: null,
        welcome_role_filter: null,
        leave_title: '👋 Au revoir',
        leave_desc: 'Au revoir {user} !',
        leave_color: '#FF0000',
        leave_thumbnail: 1,
        leave_image: null,
        leave_author_name: null,
        leave_author_icon: null,
        leave_footer: null,
        leave_role_filter: null
      };
    }

    // Confessions
    const confessions = db.prepare('SELECT * FROM confessions WHERE guild_id = ?').all(guildId);
    const confessionChannel = confessions.length > 0 ? confessions[0].channel_id : null;

    // Configuration Jeu Mot Caché
    let gameConfig = db.prepare('SELECT * FROM game_config WHERE guild_id = ?').get(guildId);
    if (!gameConfig) {
      gameConfig = { secret_phrase: '', reward_money: 0, reward_xp: 0, reward_role_id: null, is_active: 0 };
    }

    // Quarantaine
    let quarantine = db.prepare('SELECT * FROM quarantine_config WHERE guild_id = ?').get(guildId);
    if (!quarantine) {
      quarantine = { role_id: null, channel_id: null };
    }

    // Logs
    let logs = db.prepare('SELECT * FROM logs_config WHERE guild_id = ?').get(guildId);
    if (!logs) {
      logs = { channel_id: null, events: 'all' };
    }

    // Seeder de suites si manquantes
    const suites = ['Suite Privée 1 Jour', 'Suite Privée 7 Jours', 'Suite Privée 1 Mois'];
    const suitePrices = { 'Suite Privée 1 Jour': 500, 'Suite Privée 7 Jours': 2000, 'Suite Privée 1 Mois': 7000 };
    const suiteDescs = {
      'Suite Privée 1 Jour': 'Votre suite privée personnelle (salon textuel) pendant 24 heures.',
      'Suite Privée 7 Jours': 'Votre suite privée personnelle (salon textuel) pendant une semaine.',
      'Suite Privée 1 Mois': 'Votre suite privée personnelle (salon textuel) pendant un mois.'
    };
    
    suites.forEach(sName => {
      const exists = db.prepare('SELECT 1 FROM shop WHERE guild_id = ? AND item_name = ?').get(guildId, sName);
      if (!exists) {
        db.prepare('INSERT INTO shop (guild_id, item_name, price, description, role_id) VALUES (?, ?, ?, ?, ?)')
          .run(guildId, sName, suitePrices[sName], suiteDescs[sName], null);
      }
    });

    // Boutique (Shop)
    const { ensureDefaultShopItems } = require('./database/db');
    ensureDefaultShopItems(guildId);
    const shopItems = db.prepare('SELECT * FROM shop WHERE guild_id = ?').all(guildId);

    // Récompenses de niveaux
    const levelRewards = db.prepare('SELECT * FROM level_rewards WHERE guild_id = ? ORDER BY level ASC').all(guildId);

    // Configuration Leveling
    let levelingConfig = db.prepare('SELECT * FROM leveling_config WHERE guild_id = ?').get(guildId);
    if (!levelingConfig) {
      levelingConfig = {
        xp_min: 15,
        xp_max: 25,
        karma_min: 1,
        karma_max: 3,
        money_min: 2,
        money_max: 5,
        nsfw_xp_reward: 0,
        nsfw_money_reward: 0,
        announce_channel: 'current',
        announce_msg: 'Bravo {user} ! Tu passes au niveau {level} !'
      };
    }

    const automodConfig = getAutomodConfig(guildId);

    // Auto-rôles
    const autoroleEmbeds = getAutoroleEmbeds(guildId);
    for (const embed of autoroleEmbeds) {
      embed.options = getAutoroleOptions(embed.message_id);
      if (embed.selectors_json) {
        try {
          embed.selectors = JSON.parse(embed.selectors_json);
        } catch (e) {
          embed.selectors = [];
        }
      } else {
        embed.selectors = [];
      }
    }
    const autorolesOnJoin = getAutorolesOnJoin(guildId);
    const autorolesOnRole = getAutorolesOnRole(guildId);

    // Counting
    const countingChannels = getCountingChannels(guildId);

    // Permissions Config
    let permissionsConfig = db.prepare('SELECT * FROM permissions_config WHERE guild_id = ?').get(guildId);
    if (!permissionsConfig) {
      permissionsConfig = { admin_role_id: null, modo_role_id: null, dashboard_roles: '[]', admin_cmds_roles: '[]', modo_cmds_roles: '[]' };
    }

    const { getBumpConfig, getShopConfig, getBoostConfig } = require('./database/db');
    const bumpConfig = getBumpConfig(guildId);
    const shopConfig = getShopConfig(guildId);
    const boostConfig = getBoostConfig(guildId);

    // Tribunal Config
    const tribunalDb = require('./utils/tribunal_db');
    const tribunalConfig = tribunalDb.getTribunalConfig(guildId);
    const { getAllActionRewards } = require('./database/db');
    const actionRewards = getAllActionRewards(guildId);

    const recurringEmbeds = db.prepare('SELECT * FROM recurring_embeds WHERE guild_id = ?').all(guildId) || [];

    res.json({
      welcome_leave: welcomeLeave,
      boost_config: boostConfig,
      permissions_config: permissionsConfig,
      confession: { channel_id: confessionChannel },
      confessions: confessions,
      game_config: gameConfig,
      quarantine: quarantine,
      logs: logs,
      shop: shopItems,
      level_rewards: levelRewards,
      leveling_config: levelingConfig,
      automod_config: automodConfig,
      autorole_embeds: autoroleEmbeds,
      recurring_embeds: recurringEmbeds,
      autoroles_on_join: autorolesOnJoin,
      autoroles_on_role: autorolesOnRole,
      counting_channels: countingChannels,
      bump_config: bumpConfig,
      shop_config: shopConfig,
      tribunal_config: tribunalConfig,
      action_rewards: actionRewards
    });
  } catch (error) {
    console.error('Erreur chargement config:', error);
    res.status(500).json({ error: 'Erreur chargement' });
  }
});

// Sauvegarder la configuration des permissions (admin & modo)
app.post('/api/config/permissions', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { admin_role_id, modo_role_id, dashboard_roles, admin_cmds_roles, modo_cmds_roles } = req.body || {};
    const { updatePermissionsConfig } = require('./database/db');

    updatePermissionsConfig(
      guildId,
      admin_role_id || null,
      modo_role_id || null,
      dashboard_roles || [],
      admin_cmds_roles || [],
      modo_cmds_roles || []
    );
    require('./utils/dashboardAuth').clearPermissionCache();

    res.json({ success: true });
  } catch (error) {
    console.error('Erreur sauvegarde permissions:', error);
    res.status(500).json({ error: 'Erreur interne' });
  }
});

// 2. Sauvegarder Bienvenue & Départ
app.post('/api/config/welcome-leave', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const {
      welcome_channel, leave_channel, welcome_title, welcome_desc,
      welcome_color, welcome_thumbnail, welcome_image, welcome_author_name, welcome_author_icon, welcome_footer, welcome_role_filter,
      leave_title, leave_desc, leave_color, leave_thumbnail, leave_image, leave_author_name, leave_author_icon, leave_footer, leave_role_filter
    } = req.body || {};

    db.prepare(`
      INSERT INTO welcome_leave (
        guild_id, welcome_channel, leave_channel, welcome_title, welcome_desc,
        welcome_color, welcome_thumbnail, welcome_image, welcome_author_name, welcome_author_icon, welcome_footer, welcome_role_filter,
        leave_title, leave_desc, leave_color, leave_thumbnail, leave_image, leave_author_name, leave_author_icon, leave_footer, leave_role_filter
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(guild_id) DO UPDATE SET
        welcome_channel = excluded.welcome_channel,
        leave_channel = excluded.leave_channel,
        welcome_title = excluded.welcome_title,
        welcome_desc = excluded.welcome_desc,
        welcome_color = excluded.welcome_color,
        welcome_thumbnail = excluded.welcome_thumbnail,
        welcome_image = excluded.welcome_image,
        welcome_author_name = excluded.welcome_author_name,
        welcome_author_icon = excluded.welcome_author_icon,
        welcome_footer = excluded.welcome_footer,
        welcome_role_filter = excluded.welcome_role_filter,
        leave_title = excluded.leave_title,
        leave_desc = excluded.leave_desc,
        leave_color = excluded.leave_color,
        leave_thumbnail = excluded.leave_thumbnail,
        leave_image = excluded.leave_image,
        leave_author_name = excluded.leave_author_name,
        leave_author_icon = excluded.leave_author_icon,
        leave_footer = excluded.leave_footer,
        leave_role_filter = excluded.leave_role_filter
    `).run(
      guildId, welcome_channel || null, leave_channel || null, welcome_title || '', welcome_desc || '',
      welcome_color || '#00FF00', welcome_thumbnail ? 1 : 0, welcome_image || null, welcome_author_name || null, welcome_author_icon || null, welcome_footer || null, welcome_role_filter || null,
      leave_title || '', leave_desc || '', leave_color || '#FF0000', leave_thumbnail ? 1 : 0, leave_image || null, leave_author_name || null, leave_author_icon || null, leave_footer || null, leave_role_filter || null
    );

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// 2.b Récupérer et Sauvegarder la configuration Boost
app.get('/api/config/boost', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { getBoostConfig } = require('./database/db');
    const config = getBoostConfig(guildId);
    res.json(config);
  } catch (error) {
    console.error('Erreur lecture config boost:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/boost', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { updateBoostConfig } = require('./database/db');
    updateBoostConfig(guildId, req.body || {});
    res.json({ success: true });
  } catch (error) {
    console.error('Erreur sauvegarde config boost:', error);
    res.status(500).json({ error: error.message });
  }
});

// 3. Sauvegarder Confessions
app.post('/api/config/confessions', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { channels } = req.body || {}; // Un tableau de { channel_id, confession_name, use_thread }
    if (!Array.isArray(channels)) {
      return res.status(400).json({ error: 'Un tableau de salons est requis.' });
    }

    db.transaction(() => {
      db.prepare('DELETE FROM confessions WHERE guild_id = ?').run(guildId);
      const stmt = db.prepare(`
        INSERT INTO confessions (guild_id, channel_id, confession_name, use_thread, require_validation, validation_channel_id, ping_role_id)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const ch of channels) {
        if (ch.channel_id) {
          stmt.run(
            guildId,
            ch.channel_id,
            ch.confession_name || 'Confession Anonyme',
            ch.use_thread ? 1 : 0,
            ch.require_validation ? 1 : 0,
            ch.validation_channel_id || null,
            ch.ping_role_id || null
          );
        }
      }
    })();

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// 4. Sauvegarder Quarantaine
app.post('/api/config/quarantine', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { role_id, channel_id } = req.body || {};

    db.prepare(`
      INSERT OR REPLACE INTO quarantine_config (guild_id, role_id, channel_id)
      VALUES (?, ?, ?)
    `).run(guildId, role_id || null, channel_id || null);

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// Sauvegarder la configuration du Tribunal
app.post('/api/config/tribunal', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { category_id, judge_role_id, lawyer_role_id, accused_role_id, plaintiff_role_id, channel_prefix, access_roles, auto_delete_minutes } = req.body || {};
    const tribunalDb = require('./utils/tribunal_db');
    tribunalDb.updateTribunalConfig(guildId, {
      categoryId: category_id || '',
      judgeRoleId: judge_role_id || '',
      lawyerRoleId: lawyer_role_id || '',
      accusedRoleId: accused_role_id || '',
      plaintiffRoleId: plaintiff_role_id || '',
      channelPrefix: channel_prefix || '⚖️┆procès-',
      accessRoles: Array.isArray(access_roles) ? access_roles : (typeof access_roles === 'string' ? JSON.parse(access_roles || '[]') : []),
      autoDeleteMinutes: parseInt(auto_delete_minutes) || 5
    });

    const botApiPort = process.env.BOT_API_PORT || 49605;
    fetch(`http://127.0.0.1:${botApiPort}/bot/sync-channels-hook`, { method: 'POST' }).catch(() => {});

    res.json({ success: true });
  } catch (error) {
    console.error('Erreur sauvegarde config tribunal:', error);
    res.status(500).json({ error: error.message });
  }
});

// Sauvegarder la configuration de la Boutique (catégorie et préfixe suites privées)
app.post('/api/config/shop-settings', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { private_suite_category_id, suite_channel_prefix, shop_channel_id } = req.body || {};
    const { updateShopConfig } = require('./database/db');
    updateShopConfig(guildId, private_suite_category_id || null, suite_channel_prefix || '👑┆suite-', shop_channel_id || null);

    const botApiPort = process.env.BOT_API_PORT || 49605;
    fetch(`http://127.0.0.1:${botApiPort}/bot/sync-channels-hook`, { method: 'POST' }).catch(() => {});
    fetch(`http://127.0.0.1:${botApiPort}/bot/shop/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, channelId: shop_channel_id || null })
    }).catch(() => {});

    res.json({ success: true });
  } catch (error) {
    console.error('Erreur sauvegarde config boutique:', error);
    res.status(500).json({ error: error.message });
  }
});

// Resynchroniser manuellement tous les salons (suites privées, tribunal) et renvoyer à neuf
// tous les panels d'embeds de tickets. NB : ces deux comportements vivaient auparavant dans
// deux handlers Express enregistrés sur la même route ('/api/config/sync-channels'), ce qui
// rendait le second totalement inatteignable (Express ne garde que le premier). On les fusionne
// ici en un seul handler pour que les deux actions s'exécutent réellement.
app.post('/api/config/sync-channels', async (req, res) => {
  try {
    const botApiPort = process.env.BOT_API_PORT || 49605;
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });
    await fetch(`http://127.0.0.1:${botApiPort}/bot/sync-channels-hook`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guildId })
    }).catch(() => null);

    let resendCount = 0;
    const { getTicketPanels } = require('./database/db');
    const panels = getTicketPanels(guildId);
    for (const p of panels) {
      if (p.channel_id) {
        const result = await sendTicketPanelViaBot(p.id, true);
        if (result.success) resendCount++;
      }
    }

    res.json({ success: true, message: `Resynchronisation effectuée ! ${resendCount} panel(s) d'embeds renvoyé(s) à neuf dans vos salons.` });
  } catch (error) {
    console.error('Erreur resynchronisation manuelle:', error);
    res.status(500).json({ error: error.message });
  }
});

// 5. Sauvegarder Logs d'activité
app.post('/api/config/logs', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { channel_id, events } = req.body || {};

    db.prepare(`
      INSERT OR REPLACE INTO logs_config (guild_id, channel_id, events)
      VALUES (?, ?, ?)
    `).run(guildId, channel_id || null, events || 'all');

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// 6. Ajouter un objet/rôle à la Boutique
app.post('/api/config/shop/add', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { item_name, price, description, role_id, role_duration_ms, reward_xp, reward_karma } = req.body || {};
    if (!item_name || !price) {
      return res.status(400).json({ error: 'Nom et prix requis' });
    }

    db.prepare(`
      INSERT OR REPLACE INTO shop (guild_id, item_name, price, description, role_id, role_duration_ms, reward_xp, reward_karma)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      guildId,
      item_name,
      price,
      description || '',
      role_id || null,
      role_duration_ms || 0,
      reward_xp || 0,
      reward_karma || 0
    );

    const botApiPort = process.env.BOT_API_PORT || 49605;
    fetch(`http://127.0.0.1:${botApiPort}/bot/shop/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId })
    }).catch(() => {});

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// 7. Supprimer un objet de la Boutique
app.post('/api/config/shop/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { item_name, rowid } = req.body || {};
    if (item_name && item_name.toLowerCase().startsWith('suite privée')) {
      return res.status(400).json({ error: 'Les suites privées ne peuvent pas être supprimées.' });
    }

    db.prepare(`
      DELETE FROM shop
      WHERE guild_id = ?
        AND (
          (? IS NOT NULL AND rowid = ?)
          OR item_name = ?
          OR TRIM(item_name) = TRIM(?)
          OR LOWER(TRIM(item_name)) = LOWER(TRIM(?))
        )
    `).run(guildId, rowid || null, rowid || null, item_name, item_name, item_name);

    const botApiPort = process.env.BOT_API_PORT || 49605;
    fetch(`http://127.0.0.1:${botApiPort}/bot/shop/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId })
    }).catch(() => {});

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// 7.5 Modifier le prix d'un objet de la Boutique
app.post('/api/config/shop/update-price', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { item_name, price, rowid } = req.body || {};
    if (!item_name || price === undefined) {
      return res.status(400).json({ error: 'Nom et prix requis' });
    }

    db.prepare(`
      UPDATE shop SET price = ?
      WHERE guild_id = ?
        AND (
          (? IS NOT NULL AND rowid = ?)
          OR item_name = ?
          OR TRIM(item_name) = TRIM(?)
          OR LOWER(TRIM(item_name)) = LOWER(TRIM(?))
        )
    `).run(price, guildId, rowid || null, rowid || null, item_name, item_name, item_name);

    const botApiPort = process.env.BOT_API_PORT || 49605;
    fetch(`http://127.0.0.1:${botApiPort}/bot/shop/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId })
    }).catch(() => {});

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// 7.6 Forcer l'actualisation du message Boutique sur Discord
app.post('/api/config/shop/refresh-discord', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const botRes = await fetch(`http://127.0.0.1:${botApiPort}/bot/shop/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId })
    });
    const botData = await botRes.json();
    res.json(botData);
  } catch (error) {
    console.error('Erreur refresh-discord shop:', error);
    res.status(500).json({ error: error.message });
  }
});

// 8. Ajouter une récompense de niveau
app.post('/api/config/level-rewards/add', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { level, role_id } = req.body || {};
    if (!level || !role_id) {
      return res.status(400).json({ error: 'Niveau et rôle requis' });
    }

    db.prepare(`
      INSERT OR REPLACE INTO level_rewards (guild_id, level, role_id)
      VALUES (?, ?, ?)
    `).run(guildId, level, role_id);

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// 9. Supprimer une récompense de niveau
app.post('/api/config/level-rewards/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { level } = req.body || {};

    db.prepare('DELETE FROM level_rewards WHERE guild_id = ? AND level = ?').run(guildId, level);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// 10. Sauvegarder la configuration de leveling (min/max XP, annonce)
app.post('/api/config/leveling', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { 
      xp_min, xp_max, 
      karma_min, karma_max, 
      money_min, money_max, 
      nsfw_xp_reward, nsfw_money_reward, 
      announce_channel, announce_msg,
      xp_base, xp_factor,
      curve_base, curve_step, curve_power,
      xp_cooldown, xp_length_mode, xp_length_full, xp_ignored_channels, voice_xp_per_min
    } = req.body || {};
    const num = (v, d, f = parseInt) => { const n = f(v); return Number.isFinite(n) ? n : d; };
    const ignored = (Array.isArray(xp_ignored_channels) ? xp_ignored_channels : String(xp_ignored_channels || '').split(','))
      .map(x => String(x).trim()).filter(x => /^\d{17,20}$/.test(x)).join(',');

    db.prepare(`
      INSERT OR REPLACE INTO leveling_config (
        guild_id, xp_min, xp_max, 
        karma_min, karma_max, 
        money_min, money_max, 
        nsfw_xp_reward, nsfw_money_reward, 
        announce_channel, announce_msg,
        xp_base, xp_factor,
        curve_base, curve_step, curve_power,
        xp_cooldown, xp_length_mode, xp_length_full, xp_ignored_channels, voice_xp_per_min
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      guildId,
      xp_min !== undefined ? parseInt(xp_min) : 15,
      xp_max !== undefined ? parseInt(xp_max) : 25,
      karma_min !== undefined ? parseInt(karma_min) : 1,
      karma_max !== undefined ? parseInt(karma_max) : 3,
      money_min !== undefined ? parseInt(money_min) : 2,
      money_max !== undefined ? parseInt(money_max) : 5,
      nsfw_xp_reward !== undefined ? parseInt(nsfw_xp_reward) : 0,
      nsfw_money_reward !== undefined ? parseInt(nsfw_money_reward) : 0,
      announce_channel || 'current',
      announce_msg || 'Bravo {user} ! Tu passes au niveau {level} !',
      xp_base !== undefined ? parseInt(xp_base) : 120,
      xp_factor !== undefined ? parseFloat(xp_factor) : 1.35,
      Math.max(1, num(curve_base, 600)),
      Math.max(0, num(curve_step, 80)),
      Math.min(3, Math.max(0.5, num(curve_power, 1.5, parseFloat))),
      Math.max(0, num(xp_cooldown, 3)),
      xp_length_mode === undefined ? 1 : (xp_length_mode ? 1 : 0),
      Math.max(10, num(xp_length_full, 150)),
      ignored,
      Math.max(0, num(voice_xp_per_min, 10))
    );

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// 10b. Réinitialiser les messages NSFW de tous les membres (FEU)
app.post('/api/config/leveling/reset-nsfw', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    db.prepare('UPDATE leveling SET nsfw_messages = 0 WHERE guild_id = ?').run(guildId);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- COMMANDES PERSONNALISÉES API ---
app.get('/api/bot/custom-commands/:guildId', (req, res) => {
  const { guildId } = req.params;
  const { getCustomCommands, getCustomCommandSettings } = require('./database/db');
  res.json({
    commands: getCustomCommands(guildId),
    settings: getCustomCommandSettings(guildId)
  });
});

app.post('/api/bot/custom-commands/:guildId', (req, res) => {
  const { guildId } = req.params;
  const { command_name, description, actions_json, conditions_json } = req.body || {};
  if (!command_name) return res.status(400).json({ error: 'Nom de commande requis' });
  const { saveCustomCommand } = require('./database/db');
  const actJson = typeof actions_json === 'string' ? actions_json : JSON.stringify(actions_json || []);
  const condJson = typeof conditions_json === 'string' ? conditions_json : JSON.stringify(conditions_json || []);
  saveCustomCommand(guildId, command_name, description || '', actJson, condJson);
  res.json({ success: true });
});

app.delete('/api/bot/custom-commands/:guildId/:commandName', (req, res) => {
  const { guildId, commandName } = req.params;
  const { deleteCustomCommand } = require('./database/db');
  deleteCustomCommand(guildId, commandName);
  res.json({ success: true });
});

app.post('/api/bot/custom-commands/settings/:guildId', (req, res) => {
  const { guildId } = req.params;
  const { prefix, delete_trigger } = req.body || {};
  const { saveCustomCommandSettings } = require('./database/db');
  saveCustomCommandSettings(guildId, prefix || '/', delete_trigger ? 1 : 0);
  res.json({ success: true });
});

app.get('/api/shop-items/:guildId', (req, res) => {
  const { guildId } = req.params;
  const { ensureDefaultShopItems, db } = require('./database/db');
  ensureDefaultShopItems(guildId);
  const items = db.prepare('SELECT item_name, price FROM shop WHERE guild_id = ?').all(guildId) || [];
  res.json({ items });
});

// --- RÉACTIONS DE MOTS API ---
app.get('/api/bot/word-reactions/:guildId', (req, res) => {
  const { guildId } = req.params;
  const { getWordReactions, getWordReactionSettings } = require('./database/db');
  res.json({
    reactions: getWordReactions(guildId),
    settings: getWordReactionSettings(guildId)
  });
});

app.post('/api/bot/word-reactions/:guildId', (req, res) => {
  const { guildId } = req.params;
  const { trigger_word, emojis_json, allowed_roles_json, forbidden_roles_json, allowed_channels_json, forbidden_channels_json } = req.body || {};
  if (!trigger_word || !emojis_json) return res.status(400).json({ error: 'Mot déclencheur et émojis requis' });
  const { addWordReaction } = require('./database/db');
  addWordReaction(
    guildId,
    trigger_word,
    typeof emojis_json === 'string' ? emojis_json : JSON.stringify(emojis_json),
    typeof allowed_roles_json === 'string' ? allowed_roles_json : JSON.stringify(allowed_roles_json || []),
    typeof forbidden_roles_json === 'string' ? forbidden_roles_json : JSON.stringify(forbidden_roles_json || []),
    typeof allowed_channels_json === 'string' ? allowed_channels_json : JSON.stringify(allowed_channels_json || []),
    typeof forbidden_channels_json === 'string' ? forbidden_channels_json : JSON.stringify(forbidden_channels_json || [])
  );
  res.json({ success: true });
});

app.delete('/api/bot/word-reactions/:guildId/:id', (req, res) => {
  const { guildId, id } = req.params;
  const { deleteWordReaction } = require('./database/db');
  deleteWordReaction(guildId, id);
  res.json({ success: true });
});

app.post('/api/bot/word-reactions/settings/:guildId', (req, res) => {
  const { guildId } = req.params;
  const { is_enabled } = req.body || {};
  const { saveWordReactionSettings } = require('./database/db');
  saveWordReactionSettings(guildId, is_enabled ? 1 : 0);
  res.json({ success: true });
});

// --- LOGO BOT SERVEUR API ---
app.get('/api/bot/server-bot-profile/:guildId', (req, res) => {
  const { guildId } = req.params;
  const { getServerBotProfile } = require('./database/db');
  res.json(getServerBotProfile(guildId));
});

app.post('/api/bot/server-bot-profile/:guildId', async (req, res) => {
  const { guildId } = req.params;
  const { custom_logo_url, custom_name } = req.body || {};
  const { saveServerBotProfile } = require('./database/db');
  saveServerBotProfile(guildId, custom_logo_url || null, custom_name || null);

  let discordRes = null;
  try {
    const { client } = require('./index');
    const { updateGuildBotProfileOnDiscord } = require('./utils/helpers');
    discordRes = await updateGuildBotProfileOnDiscord(client, guildId, custom_name, custom_logo_url);
  } catch (e) {
    console.error('Erreur mise à jour profil bot:', e);
  }

  if (discordRes && discordRes.rateLimited) {
    return res.json({
      success: true,
      warning: discordRes.warning,
      custom_logo_url: custom_logo_url || null,
      custom_name: custom_name || null
    });
  }

  res.json({ success: true, custom_logo_url: custom_logo_url || null, custom_name: custom_name || null });
});

// 11. Sauvegarder la configuration du jeu Mot Caché
app.post('/api/config/game', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { secret_phrase, reward_money, reward_xp, reward_role_id, reward_chance, is_active, reset_progress, appearance_chance, letter_emoji, announce_channel, ephemeral_letters, allowed_channels } = req.body || {};

    const phraseUpper = (secret_phrase || '').toUpperCase();

    db.prepare(`
      INSERT OR REPLACE INTO game_config (guild_id, secret_phrase, reward_money, reward_xp, reward_role_id, reward_chance, is_active, appearance_chance, letter_emoji, announce_channel, ephemeral_letters, allowed_channels)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      guildId,
      phraseUpper,
      reward_money !== undefined ? parseInt(reward_money) : 0,
      reward_xp !== undefined ? parseInt(reward_xp) : 0,
      reward_role_id || null,
      reward_chance !== undefined ? parseInt(reward_chance) : 0,
      is_active ? 1 : 0,
      appearance_chance !== undefined ? parseFloat(appearance_chance) : 15,
      letter_emoji || '🔍',
      announce_channel || 'dm',
      ephemeral_letters ? 1 : 0,
      Array.isArray(allowed_channels) ? JSON.stringify(allowed_channels) : (typeof allowed_channels === 'string' ? allowed_channels : '[]')
    );

    // Réinitialiser les lettres trouvées par les utilisateurs si demandé
    if (reset_progress) {
      db.prepare('DELETE FROM user_letters WHERE guild_id = ?').run(guildId);
    }

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- API POUR LES GIFS D'ACTION ---

// 11. Récupérer tous les GIFs d'action du serveur
app.get('/api/config/action-gifs', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const gifs = getAllActionGifs(guildId);
    res.json(gifs);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// 12. Ajouter un GIF d'action
app.post('/api/config/action-gifs/add', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { action_name } = req.body || {};
    let gif_url = String(req.body?.gif_url || '').trim();
    if (!action_name || !gif_url) {
      return res.status(400).json({ error: 'Nom de l\'action et URL du GIF requis' });
    }

    // Lien de page Tenor / Giphy / Imgur → lien direct affichable par Discord
    const { resolveGifUrl, isDirectImage, DISCORD_CDN, persistDiscordGif } = require('./utils/gifResolver');
    // Lien de fichier Discord : il expire en ~24 h, on garde une copie sur le serveur
    if (DISCORD_CDN.test(gif_url)) {
      const local = await persistDiscordGif({ gif_url }, null);
      if (!local) return res.status(400).json({ error: 'Lien Discord expiré ou inaccessible : téléversez plutôt le fichier.' });
      gif_url = local;
    }
    if (/^https?:\/\//.test(gif_url)) {
      gif_url = await resolveGifUrl(gif_url);
      if (!isDirectImage(gif_url)) {
        return res.status(400).json({ error: 'Ce lien ne mène pas directement à un GIF. Sur Tenor ou Giphy, faites clic droit sur le GIF puis « Copier l\'adresse de l\'image », ou téléversez le fichier.' });
      }
    }

    addActionGif(guildId, action_name, gif_url);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// 13. Supprimer un GIF d'action
app.post('/api/config/action-gifs/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { id } = req.body || {};
    if (!id) return res.status(400).json({ error: 'ID requis' });

    deleteActionGif(guildId, id);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// Salons du nettoyage d'un membre (/nettoyer-membre)
app.get('/api/config/member-cleanup', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { getCleanupChannelIds } = require('./utils/memberDirectory');
    res.json({ channel_ids: getCleanupChannelIds(guildId) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/member-cleanup', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const ids = Array.isArray(req.body?.channel_ids) ? req.body.channel_ids : [];
    const { setCleanupChannelIds } = require('./utils/memberDirectory');
    res.json({ success: true, channel_ids: setCleanupChannelIds(guildId, ids) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// Déplacer un GIF rangé sous la mauvaise action
app.post('/api/config/action-gifs/move', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const id = Number(req.body?.id);
    const action = String(req.body?.action_name || '').trim();
    if (!id || !/^[a-z0-9_-]{2,32}$/i.test(action)) return res.status(400).json({ error: 'GIF ou action invalide' });
    const { db } = require('./database/db');
    const r = db.prepare('UPDATE action_gifs SET action_name = ? WHERE guild_id = ? AND id = ?').run(action, guildId, id);
    res.json({ success: r.changes > 0 });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// Phrases personnalisées d'une action (une par ligne)
app.get('/api/config/action-phrases', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { db } = require('./database/db');
    res.json(db.prepare('SELECT action_name, self_message, target_message FROM custom_action_messages WHERE guild_id = ?').all(guildId));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/action-phrases', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const action = String(req.body?.action_name || '').trim();
    if (!/^[a-z0-9_-]{2,32}$/i.test(action)) return res.status(400).json({ error: 'Action invalide' });
    const clean = v => String(v || '').split(/\r?\n/).map(l => l.trim().slice(0, 500)).filter(Boolean).slice(0, 100).join('\n');
    const { updateCustomActionMessage } = require('./database/db');
    updateCustomActionMessage(guildId, action, clean(req.body?.self_message), clean(req.body?.target_message));
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- RECOMPENSES PAR ACTION (KARMA & PIECES) ---
app.get('/api/config/action-rewards', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { getAllActionRewards } = require('./database/db');
    const rewards = getAllActionRewards(guildId);
    res.json(rewards);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/action-rewards', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { action_name, min_money, max_money, min_karma, max_karma } = req.body || {};
    if (!action_name) return res.status(400).json({ error: 'Nom de l\'action requis' });

    const { updateActionReward } = require('./database/db');
    updateActionReward(guildId, action_name, {
      min_money: min_money !== undefined ? parseInt(min_money) : 5,
      max_money: max_money !== undefined ? parseInt(max_money) : 15,
      min_karma: min_karma !== undefined ? parseInt(min_karma) : 1,
      max_karma: max_karma !== undefined ? parseInt(max_karma) : 3
    });

    res.json({ success: true, message: 'Récompenses de l\'action sauvegardées !' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/action-rewards/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { action_name } = req.body || {};
    if (!action_name) return res.status(400).json({ error: 'Nom de l\'action requis' });

    const { db } = require('./database/db');
    db.prepare('DELETE FROM action_rewards WHERE guild_id = ? AND action_name = ?').run(guildId, action_name);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- CASINO CONFIG ENDPOINTS ---
app.get('/api/config/casino', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { getAllCasinoConfigs } = require('./database/db');
    const configs = getAllCasinoConfigs(guildId);
    res.json(configs);
  } catch (error) {
    console.error('Erreur GET /api/config/casino:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/casino', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { game_name, win_rate, min_bet, max_bet, payout_multiplier, is_enabled } = req.body || {};
    if (!game_name) return res.status(400).json({ error: 'Nom du jeu requis' });

    const { updateCasinoConfig } = require('./database/db');
    updateCasinoConfig(guildId, game_name, {
      win_rate: parseInt(win_rate),
      min_bet: parseInt(min_bet),
      max_bet: parseInt(max_bet),
      payout_multiplier: parseFloat(payout_multiplier),
      is_enabled: is_enabled ? 1 : 0
    });

    res.json({ success: true, message: 'Configuration Casino sauvegardée !' });
  } catch (error) {
    console.error('Erreur POST /api/config/casino:', error);
    res.status(500).json({ error: error.message });
  }
});

// --- GUILD MODULES ENDPOINTS ---
app.get('/api/config/modules', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { getGuildModules } = require('./database/db');
    const modules = getGuildModules(guildId);
    res.json(modules);
  } catch (error) {
    console.error('Erreur GET /api/config/modules:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/modules', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { module_key, is_enabled, set_all, action_all } = req.body || {};
    const { updateGuildModule, updateAllGuildModules } = require('./database/db');

    if (set_all) {
      updateAllGuildModules(guildId, action_all === 'enable');
      return res.json({ success: true, message: action_all === 'enable' ? 'Tous les modules ont été activés !' : 'Tous les modules ont été désactivés !' });
    }

    if (!module_key) return res.status(400).json({ error: 'Clé du module requise' });

    updateGuildModule(guildId, module_key, Boolean(is_enabled));
    res.json({ success: true, message: 'État du module mis à jour !' });
  } catch (error) {
    console.error('Erreur POST /api/config/modules:', error);
    res.status(500).json({ error: error.message });
  }
});

// --- ROLE BOOSTERS ENDPOINTS ---
app.get('/api/config/role-boosters', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { getRoleBoosters } = require('./database/db');
    const boosters = getRoleBoosters(guildId);
    res.json(boosters);
  } catch (error) {
    console.error('Erreur GET /api/config/role-boosters:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/role-boosters/add', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { role_id, xp_multiplier, karma_multiplier, money_multiplier } = req.body || {};
    if (!role_id) return res.status(400).json({ error: 'ID de rôle requis' });

    const { addOrUpdateRoleBooster } = require('./database/db');
    addOrUpdateRoleBooster(guildId, role_id, xp_multiplier, karma_multiplier, money_multiplier);
    res.json({ success: true });
  } catch (error) {
    console.error('Erreur POST /api/config/role-boosters/add:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/role-boosters/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { role_id } = req.body || {};
    if (!role_id) return res.status(400).json({ error: 'ID de rôle requis' });

    const { deleteRoleBooster } = require('./database/db');
    deleteRoleBooster(guildId, role_id);
    res.json({ success: true });
  } catch (error) {
    console.error('Erreur POST /api/config/role-boosters/delete:', error);
    res.status(500).json({ error: error.message });
  }
});

// --- INVITE TRACKER ENDPOINTS ---
app.get('/api/config/invites', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { getInviteConfig, getInviteLeaderboard } = require('./database/db');
    const config = getInviteConfig(guildId);
    const leaderboard = getInviteLeaderboard(guildId, 15);
    res.json({ config, leaderboard });
  } catch (error) {
    console.error('Erreur GET /api/config/invites:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/invites', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { log_channel_id, enabled } = req.body || {};

    const { updateInviteConfig } = require('./database/db');
    updateInviteConfig(guildId, log_channel_id || null, enabled ? 1 : 0);
    res.json({ success: true });
  } catch (error) {
    console.error('Erreur POST /api/config/invites:', error);
    res.status(500).json({ error: error.message });
  }
});

// 14. Sauvegarder la configuration d'automodération
app.post('/api/config/automod', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const {
      anti_link, anti_spam, anti_massmention, anti_badwords,
      bypass_roles, badwords_list, spam_max_msgs, massmention_limit
    } = req.body || {};

    updateAutomodConfig(guildId, {
      anti_link: anti_link ? 1 : 0,
      anti_spam: anti_spam ? 1 : 0,
      anti_massmention: anti_massmention ? 1 : 0,
      anti_badwords: anti_badwords ? 1 : 0,
      bypass_roles: bypass_roles || '',
      badwords_list: badwords_list || '',
      spam_max_msgs: spam_max_msgs !== undefined ? parseInt(spam_max_msgs) : 5,
      massmention_limit: massmention_limit !== undefined ? parseInt(massmention_limit) : 5
    });

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- SYSTEM D'AUTO-ROLES ---

// Envoyer et enregistrer un embed d'auto-rôle
app.post('/api/config/autorole-embeds/add', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { channel_id, title, description, color, thumbnail, image_url, options = [], selectors = [], type = 'buttons', mode = 'normal', existing_message_id = null, required_role_id } = req.body || {};
    if (!channel_id) return res.status(400).json({ error: 'ID du salon requis' });

    const requirementError = checkRequiredRoles({ required_role_id, options, selectors: type === 'buttons' ? [] : selectors });
    if (requirementError) return res.status(400).json({ error: requirementError });

    const finalSelectors = (type === 'buttons') ? [] : (selectors || []);
    const finalOptions = options || [];

    // 1. Communiquer avec l'API locale du bot pour envoyer ou éditer le message
    const botApiPort = process.env.BOT_API_PORT || 49605;
    const botResponse = await fetch(`http://127.0.0.1:${botApiPort}/bot/send-autorole`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guildId,
        channelId: channel_id,
        title: title || '',
        description: description || '',
        color,
        thumbnail: thumbnail ? 1 : 0,
        imageUrl: image_url,
        options: finalOptions,
        selectors: finalSelectors,
        type,
        mode,
        existingMessageId: existing_message_id
      })
    }).catch(() => null);

    if (!botResponse || !botResponse.ok) {
      const errText = botResponse ? await botResponse.text() : 'Le bot n\'est pas en ligne ou n\'a pas pu envoyer le message';
      return res.status(500).json({ error: `Erreur du bot : ${errText}` });
    }

    const { messageId } = await botResponse.json();

    // 2. Enregistrer dans SQLite
    const selectorsJson = finalSelectors.length > 0 ? JSON.stringify(finalSelectors) : null;
    addAutoroleEmbed(
      guildId, 
      messageId, 
      channel_id, 
      title || (existing_message_id ? '(Message Existant)' : 'Choix des Rôles'), 
      description || (existing_message_id ? '(Pas d\'embed)' : ''), 
      color, 
      thumbnail ? 1 : 0, 
      image_url,
      type,
      mode,
      selectorsJson,
      required_role_id
    );
    
    db.prepare('DELETE FROM autorole_options WHERE message_id = ?').run(messageId);

    if (type === 'buttons' && finalOptions.length > 0) {
      for (const opt of finalOptions) {
        addAutoroleOption(messageId, opt.role_id, opt.label, opt.emoji, opt.style || 'PRIMARY');
      }
    } else if (finalSelectors.length > 0) {
      finalSelectors.forEach(sel => {
        if (sel.options) {
          sel.options.forEach(opt => {
            addAutoroleOption(messageId, opt.role_id, opt.label, opt.emoji, opt.style || 'PRIMARY');
          });
        }
      });
    } else if (finalOptions.length > 0) {
      for (const opt of finalOptions) {
        addAutoroleOption(messageId, opt.role_id, opt.label, opt.emoji, opt.style || 'PRIMARY');
      }
    }

    res.json({ success: true, messageId });
  } catch (error) {
    console.error('Erreur API autorole embed:', error);
    res.status(500).json({ error: error.message });
  }
});

// Supprimer un embed d'auto-rôle
app.post('/api/config/autorole-embeds/delete', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { message_id, channel_id } = req.body || {};
    if (!message_id) return res.status(400).json({ error: 'ID de message requis' });

    // 1. Essayer de supprimer le message sur Discord directement
    if (typeof client !== 'undefined' && client && client.guilds) {
      const guild = client.guilds.cache.get(guildId);
      if (guild) {
        let channel = channel_id ? guild.channels.cache.get(channel_id) : null;
        if (!channel) {
          channel = guild.channels.cache.find(c => c.isTextBased() && c.messages && c.messages.cache.has(message_id));
        }
        if (channel && channel.isTextBased()) {
          const targetMsg = await channel.messages.fetch(message_id).catch(() => null);
          if (targetMsg) {
            await targetMsg.delete().catch(console.error);
          }
        }
      }
    }

    // 2. Essayer via Bot API local
    const botApiPort = process.env.BOT_API_PORT || 49605;
    await fetch(`http://127.0.0.1:${botApiPort}/bot/delete-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, channelId: channel_id, messageId: message_id })
    }).catch(() => null);

    // 3. Supprimer des tables SQLite (autorole_embeds et recurring_embeds)
    try {
      const { deleteAutoroleEmbed, deleteRecurringEmbed } = require('./database/db');
      deleteAutoroleEmbed(guildId, message_id);
      deleteRecurringEmbed(guildId, message_id);
    } catch (e) {}

    res.json({ success: true, message: 'Message Embed supprimé avec succès !' });
  } catch (error) {
    console.error('Erreur delete autorole embed:', error);
    res.status(500).json({ error: error.message });
  }
});

// --- SYSTEME D'ENVOI D'EMBEDS SIMPLE (MESSAGE PUR) ---
app.post('/api/config/send-simple-embed', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const {
      channel_id, title, description, color, thumbnail_url,
      image_url, author_name, author_icon, footer_text, footer_icon,
      ping_type, existing_message_id
    } = req.body || {};

    if (!channel_id) return res.status(400).json({ error: 'Salon de destination requis' });

    const resolveUrl = (urlStr) => {
      if (!urlStr || typeof urlStr !== 'string') return null;
      const trimmed = urlStr.trim();
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
      if (trimmed.startsWith('/')) {
        const protocol = req.protocol || 'http';
        const host = req.get('host') || '127.0.0.1:49603';
        return `${protocol}://${host}${trimmed}`;
      }
      return trimmed;
    };

    let thumbnailMode = null;
    let resolvedThumbnail = null;
    if (thumbnail_url) {
      if (thumbnail_url === 'user' && req.session.user) {
        const u = req.session.user;
        resolvedThumbnail = u.avatar
          ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png`
          : `https://cdn.discordapp.com/embed/avatars/${(BigInt(u.id) >> 22n) % 5n}.png`;
      } else if (thumbnail_url === 'server') {
        thumbnailMode = 'server';
      } else if (thumbnail_url === 'bot') {
        thumbnailMode = 'bot';
      } else {
        resolvedThumbnail = resolveUrl(thumbnail_url);
      }
    }

    let contentPayload = undefined;
    if (ping_type === 'everyone') contentPayload = '@everyone';
    else if (ping_type === 'here') contentPayload = '@here';

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const bridgeRes = await fetch(`http://127.0.0.1:${botApiPort}/bot/channel/send-embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guildId, channelId: channel_id,
        title, description, color,
        thumbnailMode, thumbnailUrl: resolvedThumbnail,
        imageUrl: resolveUrl(image_url),
        authorName: author_name, authorIcon: resolveUrl(author_icon),
        footerText: footer_text, footerIcon: resolveUrl(footer_icon),
        content: contentPayload,
        existingMessageId: existing_message_id
      })
    }).catch(() => null);

    if (!bridgeRes) return res.status(502).json({ error: "Le bot n'est pas joignable" });
    const bridgeData = await bridgeRes.json().catch(() => null);
    if (!bridgeRes.ok) return res.status(bridgeRes.status).json(bridgeData || { error: 'Erreur du bot' });

    const msgIdSaved = bridgeData.messageId;

    try {
      deleteAutoroleEmbed(guildId, msgIdSaved);
      addAutoroleEmbed(
        guildId,
        msgIdSaved,
        channel_id,
        title || 'Embed Simple',
        description || '',
        color || '#5865F2',
        thumbnail_url ? 1 : 0,
        image_url || null,
        'simple',
        'normal'
      );
    } catch (e) {
      console.error('Erreur sauvegarde embed simple dans DB:', e);
    }

    res.json({ success: true, messageId: msgIdSaved, message: 'Message Embed envoyé/mis à jour avec succès dans le salon !' });
  } catch (error) {
    console.error('Erreur send-simple-embed:', error);
    res.status(500).json({ error: error.message });
  }
});

// Supprimer un message embed du salon Discord
app.post('/api/config/embeds/delete-message', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { channel_id, message_id } = req.body || {};
    if (!channel_id || !message_id) return res.status(400).json({ error: 'Salon et ID de message requis' });

    const botApiPort = process.env.BOT_API_PORT || 49605;
    await fetch(`http://127.0.0.1:${botApiPort}/bot/delete-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, channelId: channel_id, messageId: message_id })
    }).catch(() => null);

    try {
      const { deleteAutoroleEmbed } = require('./database/db');
      deleteAutoroleEmbed(guildId, message_id);
    } catch (e) {}

    res.json({ success: true, message: 'Message Embed supprimé avec succès du salon Discord !' });
  } catch (error) {
    console.error('Erreur delete-message:', error);
    res.status(500).json({ error: error.message });
  }
});

// Endpoint pour récupérer/réhydrater les données complètes d'un message de rôle réaction existant
app.get('/api/config/autorole-embeds/fetch-message', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    let { channelId, messageId } = req.query;
    if (!messageId) return res.status(400).json({ error: 'ID ou lien de message requis' });

    let cleanMsgId = String(messageId).trim();
    const linkMatch = cleanMsgId.match(/discord(?:app)?\.com\/channels\/\d+\/(\d+)\/(\d+)/);
    if (linkMatch) {
      channelId = linkMatch[1];
      cleanMsgId = linkMatch[2];
    }

    // 1. Tenter la récupération en direct via l'API Local Bot Bridge
    const botApiPort = process.env.BOT_API_PORT || 49605;
    const botRes = await fetch(`http://127.0.0.1:${botApiPort}/guilds/${guildId}/messages/${cleanMsgId}${channelId ? `?channelId=${channelId}` : ''}`).catch(() => null);
    if (botRes && botRes.ok) {
      const msgData = await botRes.json();
      if (msgData && !msgData.error) {
        applySavedMenuSettings(guildId, cleanMsgId, msgData);
        return res.json(msgData);
      }
    }

    // 2. Fallback DB SQLite si non trouvable en direct
    const { getAutoroleEmbeds, getAutoroleOptions } = require('./database/db');
    const dbEmbeds = getAutoroleEmbeds(guildId) || [];
    const foundDb = dbEmbeds.find(e => String(e.message_id).trim() === cleanMsgId);

    if (foundDb) {
      const options = getAutoroleOptions(foundDb.message_id) || [];
      let parsedSelectors = [];
      if (foundDb.selectors_json) {
        try { parsedSelectors = JSON.parse(foundDb.selectors_json); } catch (e) {}
      }
      return res.json({
        id: foundDb.message_id,
        channel_id: foundDb.channel_id,
        title: foundDb.title || '',
        description: foundDb.description || '',
        color: foundDb.color || '#5865F2',
        thumbnail: foundDb.thumbnail ? 1 : 0,
        image_url: foundDb.image_url || '',
        type: foundDb.type || 'buttons',
        mode: foundDb.mode || 'normal',
        required_role_id: foundDb.required_role_id || '',
        options: options,
        selectors: parsedSelectors
      });
    }

    if (typeof client !== 'undefined' && client && client.guilds) {
      const guild = client.guilds.cache.get(guildId);
      if (guild) {
        let targetMsg = null;
        let foundChannelId = channelId;

        if (channelId) {
          const chan = guild.channels.cache.get(channelId);
          if (chan && chan.isTextBased()) {
            targetMsg = await chan.messages.fetch(cleanMsgId).catch(() => null);
          }
        }

        if (!targetMsg) {
          const textChannels = guild.channels.cache.filter(c => c.isTextBased() && c.viewable);
          for (const [cId, chan] of textChannels) {
            try {
              const msg = await chan.messages.fetch(cleanMsgId).catch(() => null);
              if (msg) {
                targetMsg = msg;
                foundChannelId = cId;
                break;
              }
            } catch (e) {}
          }
        }

        if (targetMsg) {
          const emb = targetMsg.embeds.length > 0 ? targetMsg.embeds[0] : null;
          const extractedOptions = [];
          const extractedSelectors = [];
          let detectedType = 'buttons';

          let title = '';
          let description = targetMsg.content || '';
          let color = '#5865F2';
          let image_url = '';
          let thumbnail = 0;

          if (emb) {
            title = emb.title || '';
            description = emb.description || targetMsg.content || '';
            if (emb.color) color = `#${emb.color.toString(16).padStart(6, '0')}`;
            if (emb.image && emb.image.url) image_url = emb.image.url;
            if (emb.thumbnail && emb.thumbnail.url) thumbnail = 1;
          }

          if (targetMsg.components && targetMsg.components.length > 0) {
            targetMsg.components.forEach((row, rIdx) => {
              const selOptions = [];
              let selType = 'buttons';
              let selPlaceholder = `Sélecteur ${rIdx + 1}`;

              row.components.forEach(comp => {
                const cType = comp.type;
                if (cType === 2 || cType === 'BUTTON') {
                  detectedType = 'buttons';
                  selType = 'buttons';
                  let rawRoleId = comp.customId || '';
                  const roleIdMatch = rawRoleId.match(/\d{17,20}/);
                  const roleId = roleIdMatch ? roleIdMatch[0] : rawRoleId;

                  const extractEmojiString = (emObj) => {
                    if (!emObj) return '';
                    if (emObj.id) {
                      return emObj.animated ? `<a:${emObj.name}:${emObj.id}>` : `<:${emObj.name}:${emObj.id}>`;
                    }
                    return emObj.name || '';
                  };

                  const optObj = {
                    role_id: roleId,
                    label: comp.label || 'Bouton',
                    emoji: extractEmojiString(comp.emoji),
                    style: comp.style === 1 ? 'PRIMARY' : (comp.style === 2 ? 'SECONDARY' : (comp.style === 3 ? 'SUCCESS' : (comp.style === 4 ? 'DANGER' : 'PRIMARY')))
                  };
                  extractedOptions.push(optObj);
                  selOptions.push(optObj);
                } else if (cType === 3 || cType === 5 || cType === 6 || cType === 7 || cType === 8 || cType === 'SELECT_MENU' || cType === 'STRING_SELECT' || cType === 'ROLE_SELECT' || cType === 'USER_SELECT' || cType === 'MENTIONABLE_SELECT') {
                  detectedType = (comp.maxValues && comp.maxValues > 1) ? 'multi_select' : 'select';
                  selType = detectedType;
                  if (comp.placeholder) selPlaceholder = comp.placeholder;
                  
                  if (comp.options && comp.options.length > 0) {
                    comp.options.filter(o => o.value !== 'autorole_clear').forEach(opt => {
                      let rawVal = opt.value || '';
                      const roleIdMatch = rawVal.match(/\d{17,20}/);
                      const roleId = roleIdMatch ? roleIdMatch[0] : rawVal;

                      const optObj = {
                        role_id: roleId,
                        label: opt.label || 'Option',
                        emoji: extractEmojiString(opt.emoji),
                        style: 'PRIMARY'
                      };
                      extractedOptions.push(optObj);
                      selOptions.push(optObj);
                    });
                  }
                }
              });

              if (selOptions.length > 0) {
                extractedSelectors.push({
                  placeholder: selPlaceholder,
                  type: selType,
                  mode: 'normal',
                  options: selOptions
                });
              }
            });
          }

          if (extractedOptions.length === 0) {
            const textToScan = `${title} ${description}`;
            const roleMentions = Array.from(textToScan.matchAll(/<@&(\d{17,20})>/g)).map(m => m[1]);
            const uniqueRoles = Array.from(new Set(roleMentions));

            if (uniqueRoles.length > 0) {
              uniqueRoles.forEach((rId, idx) => {
                const optObj = {
                  role_id: rId,
                  label: `Rôle ${idx + 1}`,
                  emoji: '📌',
                  style: 'PRIMARY'
                };
                extractedOptions.push(optObj);
              });
              extractedSelectors.push({
                placeholder: 'Rôles Détectés',
                type: 'select',
                mode: 'normal',
                options: extractedOptions
              });
            }
          }

          if (targetMsg.reactions && targetMsg.reactions.cache.size > 0 && extractedOptions.length === 0) {
            detectedType = 'reactions';
            targetMsg.reactions.cache.forEach(react => {
              const emojiStr = react.emoji.id ? `<:${react.emoji.name}:${react.emoji.id}>` : react.emoji.name;
              extractedOptions.push({
                role_id: '',
                label: `Réaction ${react.emoji.name}`,
                emoji: emojiStr,
                style: 'PRIMARY'
              });
            });
          }

          return res.json({
            id: targetMsg.id,
            channel_id: foundChannelId,
            title: title,
            description: description,
            color: color,
            thumbnail: thumbnail,
            image_url: image_url,
            type: detectedType,
            mode: 'normal',
            options: extractedOptions,
            selectors: extractedSelectors,
            author_bot: targetMsg.author ? targetMsg.author.tag : null
          });
        }
      }
    }

    res.status(404).json({ error: 'Message introuvable sur le serveur Discord' });
  } catch (error) {
    console.error('Erreur fetch autorole message:', error);
    res.status(500).json({ error: error.message });
  }
});

// Endpoint pour programmer un embed récurrent
app.post('/api/config/embeds/schedule-recurring', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    let {
      channel_id, title, description, color, thumbnail_url,
      image_url, author_name, author_icon, footer_text, ping_type,
      frequency, send_time
    } = req.body || {};
    thumbnail_url = null;

    if (!channel_id) return res.status(400).json({ error: 'Salon de destination requis' });

    const { addRecurringEmbed } = require('./database/db');
    addRecurringEmbed(
      guildId, channel_id, title, description, color || '#5865F2',
      thumbnail_url, image_url, author_name, author_icon, footer_text,
      ping_type || 'none', frequency || 'daily', send_time || '12:00'
    );

    res.json({ success: true, message: 'Message Embed récurrent programmé avec succès !' });
  } catch (error) {
    console.error('Erreur schedule-recurring:', error);
    res.status(500).json({ error: error.message });
  }
});

// Endpoint pour supprimer un embed récurrent
app.post('/api/config/recurring-embeds/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    const { id } = req.body || {};
    if (!id) return res.status(400).json({ error: 'ID requis' });

    const { deleteRecurringEmbed } = require('./database/db');
    const result = deleteRecurringEmbed(guildId, id);
    if (!result.changes) return res.status(404).json({ error: 'Embed récurrent introuvable sur ce serveur.' });
    res.json({ success: true, message: 'Message récurrent supprimé avec succès !' });
  } catch (error) {
    console.error('Erreur delete recurring embed:', error);
    res.status(500).json({ error: error.message });
  }
});

// Route pour récupérer tous les messages embeds de tous les salons du serveur
app.get('/api/config/embeds/all-server-embeds', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { getAutoroleEmbeds, getRecurringEmbeds } = require('./database/db');
    const dbEmbeds = getAutoroleEmbeds(guildId) || [];
    const dbRecurring = getRecurringEmbeds(guildId) || [];

    const allEmbeds = [];
    for (const dbE of dbEmbeds) {
      allEmbeds.push({
        id: dbE.message_id,
        channel_id: dbE.channel_id,
        channel_name: 'Salon',
        title: dbE.title || 'Embed sans titre',
        description: dbE.description || '',
        color: dbE.color || '#5865F2',
        image: dbE.image_url || '',
        thumbnail: dbE.thumbnail_url || (dbE.thumbnail ? 'server' : 'none'),
        author_name: dbE.author_name || '',
        author_icon: dbE.author_icon || '',
        footer: dbE.footer_text || '',
        is_recurring: false
      });
    }

    for (const rE of dbRecurring) {
      allEmbeds.push({
        id: rE.id,
        channel_id: rE.channel_id,
        channel_name: 'Salon',
        title: rE.title || 'Embed récurrent',
        description: rE.description || '',
        color: rE.color || '#5865F2',
        image: rE.image_url || '',
        thumbnail: rE.thumbnail_url || '',
        author_name: rE.author_name || '',
        author_icon: rE.author_icon || '',
        footer: rE.footer_text || '',
        ping_type: rE.ping_type || 'none',
        frequency: rE.frequency || 'daily',
        send_time: rE.send_time || '12:00',
        is_recurring: true
      });
    }

    res.json(allEmbeds);
  } catch (error) {
    console.error('Erreur all-server-embeds:', error);
    res.status(500).json({ error: error.message });
  }
});

// Route pour récupérer les messages du salon depuis Discord pour édition / copie
app.get('/api/config/embeds/fetch-channel-messages', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const channelId = req.query.channelId;
    if (!channelId) return res.status(400).json({ error: 'Salon requis' });

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const bridgeRes = await fetch(`http://127.0.0.1:${botApiPort}/guilds/${guildId}/channels/${channelId}/embed-messages`).catch(() => null);
    if (!bridgeRes) return res.status(502).json({ error: "Le bot n'est pas joignable" });
    const data = await bridgeRes.json().catch(() => null);
    if (!bridgeRes.ok) return res.status(bridgeRes.status).json(data || { error: 'Erreur du bot' });
    res.json(data);
  } catch (error) {
    console.error('Erreur fetch-channel-messages:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/config/embeds/fetch-message-details', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const messageId = req.query.messageId;
    let channelId = req.query.channelId;
    if (!messageId) return res.status(400).json({ error: 'Message ID requis' });

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const qs = channelId ? `?channelId=${encodeURIComponent(channelId)}` : '';
    const bridgeRes = await fetch(`http://127.0.0.1:${botApiPort}/guilds/${guildId}/messages/${messageId}${qs}`).catch(() => null);
    if (!bridgeRes) return res.status(502).json({ error: "Le bot n'est pas joignable" });
    const data = await bridgeRes.json().catch(() => null);
    if (!bridgeRes.ok) return res.status(bridgeRes.status).json(data || { error: 'Erreur du bot' });
    res.json(data);
  } catch (err) {
    console.error('Erreur fetch-message-details:', err);
    res.status(500).json({ error: err.message });
  }
});

// Sondages API Routes
app.get('/api/config/sondages', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const sondages = db.prepare('SELECT * FROM sondages WHERE guild_id = ? ORDER BY created_at DESC').all(guildId);
    const list = sondages.map(s => {
      const responses = db.prepare('SELECT * FROM sondage_responses WHERE sondage_id = ?').all(s.id);
      const total = responses.length;
      const avg = total > 0 ? (responses.reduce((acc, curr) => acc + curr.rating, 0) / total).toFixed(1) : 0;
      return { ...s, total_votes: total, avg_rating: avg };
    });
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/config/send-sondage', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { existing_sondage_id, channel_id, results_channel_id, title, description, rating_icon, text_type, color, sections, has_general_remark, avatar_image, banner_image, short_description, mentions, google_form_url } = req.body || {};
    if (!channel_id) return res.status(400).json({ error: 'Salon de destination requis' });
    if (!title) return res.status(400).json({ error: 'Titre du sondage requis' });

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const botResponse = await fetch(`http://127.0.0.1:${botApiPort}/bot/send-sondage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        existingSondageId: existing_sondage_id || null,
        guildId,
        channelId: channel_id,
        resultsChannelId: results_channel_id || null,
        title,
        description,
        ratingIcon: rating_icon || '⭐',
        textType: text_type || 'long',
        color: color || '#F1C40F',
        sections: sections || [],
        hasGeneralRemark: has_general_remark !== undefined ? has_general_remark : true,
        avatarImage: avatar_image || '',
        bannerImage: banner_image || '',
        shortDescription: short_description || '',
        mentions: mentions || [],
        googleFormUrl: google_form_url || ''
      })
    }).catch(() => null);

    if (!botResponse || !botResponse.ok) {
      const errText = botResponse ? await botResponse.text() : 'Le bot n\'est pas en ligne';
      return res.status(500).json({ error: `Erreur du bot : ${errText}` });
    }

    const data = await botResponse.json();
    res.json({ success: true, sondageId: data.sondageId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/google-forms/webhook', async (req, res) => {
  try {
    const { sondageId, userEmail, answers } = req.body || {};
    const querySondageId = req.query.sondage_id || sondageId;

    if (!querySondageId) {
      return res.status(400).json({ error: 'ID de sondage manquant dans la requête' });
    }

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const botResponse = await fetch(`http://127.0.0.1:${botApiPort}/bot/submit-google-form`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sondageId: querySondageId,
        userEmail: userEmail || '',
        answers: answers || []
      })
    }).catch(() => null);

    if (!botResponse || !botResponse.ok) {
      const errText = botResponse ? await botResponse.text() : 'Le bot n\'est pas en ligne';
      return res.status(500).json({ error: errText });
    }

    res.json({ success: true, message: 'Réponse transmise avec succès au Bot Discord !' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- API DROPS D'ÉVÉNEMENT (HALLOWEEN, NOËL, PÂQUES, ST-VALENTIN, CUSTOM) ---
app.get('/api/event-drop/config', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });
    const config = getEventDropConfig(guildId);
    res.json(config);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/event-drop/save', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });
    const updated = updateEventDropConfig(guildId, req.body);
    res.json({ success: true, config: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/event-drop/trigger', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { channelId, eventType, quantity, customName, customEmoji } = req.body || {};
    const botApiPort = process.env.BOT_API_PORT || 49605;
    const botResponse = await fetch(`http://127.0.0.1:${botApiPort}/bot/event-drop/trigger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guildId,
        channelId: channelId || null,
        eventType: eventType || null,
        quantity: quantity || null,
        customName: customName || null,
        customEmoji: customEmoji || null
      })
    }).catch(() => null);

    if (!botResponse || !botResponse.ok) {
      const errText = botResponse ? await botResponse.text() : 'Le bot n\'est pas en ligne';
      return res.status(500).json({ error: `Erreur du bot : ${errText}` });
    }

    const data = await botResponse.json();
    res.json({ success: true, channelId: data.channelId, messageId: data.messageId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/event-drop/reset', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { eventType } = req.body || {};
    const result = resetEventDrops(guildId, eventType || 'bonbon');
    res.json({ success: true, count: result.count, eventType: result.eventType });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


app.post('/api/config/delete-sondage', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });
    const { sondage_id } = req.body || {};
    db.prepare('DELETE FROM sondages WHERE id = ? AND guild_id = ?').run(sondage_id, guildId);
    db.prepare('DELETE FROM sondage_responses WHERE sondage_id = ?').run(sondage_id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Routes publiques pour l'application Formulaire Web (style Google Forms)
app.get('/api/form/:sondageId', (req, res) => {
  try {
    const sondageId = req.params.sondageId;
    const sondage = db.prepare('SELECT * FROM sondages WHERE id = ?').get(sondageId);
    if (!sondage) return res.status(404).json({ error: 'Formulaire introuvable en base de données' });
    res.json(sondage);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/form/submit', async (req, res) => {
  try {
    const { sondage_id, userTag, sectionScores, generalRemark } = req.body || {};
    if (!sondage_id) return res.status(400).json({ error: 'ID de formulaire requis' });

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const botResponse = await fetch(`http://127.0.0.1:${botApiPort}/bot/submit-web-form`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sondageId: sondage_id, userTag, sectionScores, generalRemark })
    }).catch(() => null);

    if (!botResponse || !botResponse.ok) {
      const errText = botResponse ? await botResponse.text() : 'Erreur de communication avec le Bot';
      return res.status(500).json({ error: errText });
    }

    res.json({ success: true, message: 'Évaluation transmise avec succès !' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Auto-rôles à l'arrivée
app.post('/api/config/autoroles-on-join/add', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { role_id } = req.body || {};
    if (!role_id) return res.status(400).json({ error: 'Rôle requis' });

    addAutoroleOnJoin(guildId, role_id);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/autoroles-on-join/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { role_id } = req.body || {};
    if (!role_id) return res.status(400).json({ error: 'Rôle requis' });

    deleteAutoroleOnJoin(guildId, role_id);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// Auto-rôles sur obtention
app.post('/api/config/autoroles-on-role/add', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { trigger_role_id, target_role_id } = req.body || {};
    if (!trigger_role_id || !target_role_id) return res.status(400).json({ error: 'Rôles requis' });

    addAutoroleOnRole(guildId, trigger_role_id, target_role_id);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/autoroles-on-role/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { trigger_role_id, target_role_id } = req.body || {};
    if (!trigger_role_id || !target_role_id) return res.status(400).json({ error: 'Rôles requis' });

    deleteAutoroleOnRole(guildId, trigger_role_id, target_role_id);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// API Permisions & Contrôle d'accès des Commandes Slash
app.get('/api/config/command-permissions', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { getAllCommandPermissions } = require('./database/db');
    const dbPerms = getAllCommandPermissions(guildId);
    const permMap = new Map();
    for (const p of dbPerms) {
      permMap.set(p.command_name, p);
    }

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const botCommandsRes = await fetch(`http://127.0.0.1:${botApiPort}/bot/commands`).catch(() => null);
    const botCommands = (botCommandsRes && botCommandsRes.ok) ? await botCommandsRes.json().catch(() => []) : [];

    const commandList = [];
    botCommands.forEach(cmd => {
      const cmdName = cmd.name;
      const cmdDesc = cmd.description || '';
      const cmdCat = cmd.category || 'Général';

      const dbP = permMap.get(cmdName) || {};
      let allowedRoles = [];
      let deniedRoles = [];
      let allowedUsers = [];
      try { allowedRoles = JSON.parse(dbP.allowed_roles || '[]'); } catch (e) {}
      try { deniedRoles = JSON.parse(dbP.denied_roles || '[]'); } catch (e) {}
      try { allowedUsers = JSON.parse(dbP.allowed_users || '[]'); } catch (e) {}

      commandList.push({
        name: cmdName,
        description: cmdDesc,
        category: cmdCat,
        enabled: dbP.enabled !== undefined ? Boolean(dbP.enabled) : true,
        allowed_roles: allowedRoles,
        denied_roles: deniedRoles,
        allowed_users: allowedUsers
      });
    });

    commandList.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    res.json(commandList);
  } catch (err) {
    console.error('Erreur GET /api/config/command-permissions:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/config/command-permissions', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { command_name, enabled, allowed_roles, denied_roles, allowed_users } = req.body || {};
    if (!command_name) return res.status(400).json({ error: 'Nom de commande manquant' });

    const { setCommandPermission } = require('./database/db');
    setCommandPermission(guildId, command_name, {
      enabled: enabled !== undefined ? enabled : true,
      allowed_roles: allowed_roles || [],
      allowed_users: allowed_users || [],
      denied_roles: denied_roles || []
    });

    res.json({ success: true, message: `Permissions de la commande /${command_name} mises à jour avec succès.` });
  } catch (err) {
    console.error('Erreur POST /api/config/command-permissions:', err);
    res.status(500).json({ error: err.message });
  }
});

// API SYSTÈME DE QUÊTES & MISSIONS
app.get('/api/config/quests', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { getQuests } = require('./database/db');
    const quests = getQuests(guildId);
    const parsedQuests = quests.map(q => {
      let channels = [];
      try { channels = JSON.parse(q.channel_ids || '[]'); } catch (e) {}
      return {
        ...q,
        channel_ids: channels
      };
    });
    res.json(parsedQuests);
  } catch (err) {
    console.error('Erreur GET /api/config/quests:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/config/quests/add', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { addQuest } = require('./database/db');
    addQuest(guildId, req.body);
    res.json({ success: true, message: 'Quête ajoutée avec succès !' });
  } catch (err) {
    console.error('Erreur POST /api/config/quests/add:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/config/quests/update', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { id, ...data } = req.body || {};
    if (!id) return res.status(400).json({ error: 'ID de quête manquant' });

    const { updateQuest } = require('./database/db');
    const result = updateQuest(guildId, id, data);
    if (!result.changes) return res.status(404).json({ error: 'Quête introuvable sur ce serveur.' });
    res.json({ success: true, message: 'Quête mise à jour avec succès !' });
  } catch (err) {
    console.error('Erreur POST /api/config/quests/update:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/config/quests/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { id } = req.body || {};
    if (!id) return res.status(400).json({ error: 'ID de quête manquant' });

    const { deleteQuest } = require('./database/db');
    const result = deleteQuest(guildId, id);
    if (!result.changes) return res.status(404).json({ error: 'Quête introuvable sur ce serveur.' });
    res.json({ success: true, message: 'Quête supprimée avec succès !' });
  } catch (err) {
    console.error('Erreur POST /api/config/quests/delete:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/config/autoroles-on-role/sync', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const bridgeRes = await fetch(`http://127.0.0.1:${botApiPort}/bot/autoroles-on-role/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId })
    }).catch(() => null);
    if (!bridgeRes) return res.status(502).json({ error: "Le bot n'est pas joignable" });
    const data = await bridgeRes.json().catch(() => null);
    if (!bridgeRes.ok) return res.status(bridgeRes.status).json(data || { error: 'Erreur du bot' });
    res.json(data);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- SYSTEM DE COMPTAGE (COUNTING) ---

app.post('/api/config/counting/add', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { channel_id, mode, start_number, emoji_success, emoji_error, emoji_highscore, emoji_chance } = req.body || {};
    if (!channel_id || !mode) return res.status(400).json({ error: 'Informations incomplètes' });

    const num = start_number !== undefined ? parseFloat(start_number) : 0;
    const { addCountingChannel } = require('./database/db');
    addCountingChannel(
      guildId, 
      channel_id, 
      mode, 
      num, 
      emoji_success || '✅', 
      emoji_error || '❌', 
      emoji_highscore || '🏆', 
      emoji_chance || '🍀'
    );
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/counting/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });
    const { channel_id } = req.body || {};
    if (!channel_id) return res.status(400).json({ error: 'ID requis' });

    deleteCountingChannel(guildId, channel_id);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- ENDPOINTS ANNONCES & PRÉSENTATIONS DANS LES SALONS ---

app.post('/api/config/announce-features', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { channel_id } = req.body || {};
    if (!channel_id) return res.status(400).json({ error: 'Salon de destination requis' });

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const bridgeRes = await fetch(`http://127.0.0.1:${botApiPort}/bot/announce/features`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, channelId: channel_id })
    }).catch(() => null);
    if (!bridgeRes) return res.status(502).json({ error: "Le bot n'est pas joignable" });
    const data = await bridgeRes.json().catch(() => null);
    if (!bridgeRes.ok) return res.status(bridgeRes.status).json(data || { error: 'Erreur du bot' });
    res.json(data);
  } catch (error) {
    console.error('Erreur announce-features:', error);
    res.status(500).json({ error: error.message });
  }
});

// --- ENVOI D'EMBED SIMPLE PAR LE DASHBOARD ---
app.get('/api/config/embeds/fetch-channel-messages', async (req, res) => {
  try {
    const channelId = req.query.channelId;
    if (!channelId) return res.json([]);

    const { client } = require('./index');
    const channel = client.channels.cache.get(channelId) || await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased()) return res.json([]);

    const fetchedMessages = await channel.messages.fetch({ limit: 50 }).catch(() => null);
    if (!fetchedMessages) return res.json([]);

    const botEmbeds = fetchedMessages
      .filter(m => m.author.id === client.user.id && m.embeds && m.embeds.length > 0)
      .map(m => {
        const emb = m.embeds[0];
        return {
          id: m.id,
          title: emb.title || '(Sans titre)',
          description: emb.description || '',
          color: emb.hexColor || '#5865F2',
          image: emb.image ? emb.image.url : '',
          author_name: emb.author ? emb.author.name : '',
          author_icon: emb.author ? emb.author.iconURL : '',
          footer: emb.footer ? emb.footer.text : ''
        };
      });

    res.json(botEmbeds);
  } catch (error) {
    console.error('Erreur fetch-channel-messages:', error);
    res.json([]);
  }
});

app.post('/api/config/send-simple-embed', async (req, res) => {
  try {
    const {
      channel_id,
      title,
      description,
      color,
      thumbnail_url,
      image_url,
      author_name,
      author_icon,
      footer_text,
      ping_type,
      existing_message_id
    } = req.body || {};

    if (!channel_id) return res.status(400).json({ error: 'Salon de destination requis' });

    const { client } = require('./index');
    const { EmbedBuilder } = require('discord.js');

    const channel = client.channels.cache.get(channel_id) || await client.channels.fetch(channel_id).catch(() => null);
    if (!channel || !channel.isTextBased()) {
      return res.status(404).json({ error: 'Salon introuvable ou inaccessible par le bot.' });
    }

    const embed = new EmbedBuilder();

    if (title && title.trim()) embed.setTitle(title.trim());
    if (description && description.trim()) embed.setDescription(description.trim());
    if (color && color.trim()) embed.setColor(color.trim());

    // Miniature (Thumbnail)
    let finalThumb = null;
    if (thumbnail_url === 'user') {
      if (req.session && req.session.user) {
        finalThumb = req.session.user.avatar_url || (req.session.user.avatar ? `https://cdn.discordapp.com/avatars/${req.session.user.id}/${req.session.user.avatar}.png` : null);
      }
      if (!finalThumb) finalThumb = client.user.displayAvatarURL({ dynamic: true });
    } else if (thumbnail_url === 'server') {
      if (channel.guild) {
        finalThumb = channel.guild.iconURL({ dynamic: true, size: 256 }) || (channel.guild.icon ? `https://cdn.discordapp.com/icons/${channel.guild.id}/${channel.guild.icon}.png?size=256` : null);
      }
    } else if (thumbnail_url === 'bot') {
      finalThumb = client.user.displayAvatarURL({ dynamic: true });
    } else if (thumbnail_url && thumbnail_url.startsWith('http')) {
      finalThumb = thumbnail_url.trim();
    }

    if (finalThumb) embed.setThumbnail(finalThumb);

    // Image
    if (image_url && image_url.trim()) {
      embed.setImage(image_url.trim());
    }

    // Auteur
    if (author_name && author_name.trim()) {
      embed.setAuthor({
        name: author_name.trim(),
        iconURL: (author_icon && author_icon.trim().startsWith('http')) ? author_icon.trim() : undefined
      });
    }

    // Footer
    if (footer_text && footer_text.trim()) {
      embed.setFooter({ text: footer_text.trim() });
    }

    // Pings / Mentions
    let content = null;
    if (ping_type === 'everyone') content = '@everyone';
    if (ping_type === 'here') content = '@here';

    if (existing_message_id && existing_message_id.trim()) {
      const msg = await channel.messages.fetch(existing_message_id.trim()).catch(() => null);
      if (!msg) return res.status(404).json({ error: 'Message existant introuvable dans ce salon.' });
      await msg.edit({ content: content || null, embeds: [embed] });
      return res.json({ success: true, message: '✅ Message Embed modifié avec succès !' });
    } else {
      await channel.send({ content: content || null, embeds: [embed] });
      return res.json({ success: true, message: '✅ Message Embed envoyé avec succès !' });
    }
  } catch (error) {
    console.error('Erreur send-simple-embed:', error);
    res.status(500).json({ error: error.message || 'Impossible d\'envoyer l\'embed' });
  }
});

app.post('/api/config/announce-commands', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné' });

    const { channel_id } = req.body || {};
    if (!channel_id) return res.status(400).json({ error: 'Salon de destination requis' });

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const bridgeRes = await fetch(`http://127.0.0.1:${botApiPort}/bot/announce/commands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, channelId: channel_id })
    }).catch(() => null);
    if (!bridgeRes) return res.status(502).json({ error: "Le bot n'est pas joignable" });
    const data = await bridgeRes.json().catch(() => null);
    if (!bridgeRes.ok) return res.status(bridgeRes.status).json(data || { error: 'Erreur du bot' });
    res.json(data);
  } catch (error) {
    console.error('Erreur announce-commands:', error);
    res.status(500).json({ error: error.message });
  }
});

// --- CARTE DES MEMBRES (MAP LOCATIONS) ---

app.get('/api/config/map-locations', async (req, res) => {
  try {
    const guildId = (req.query && req.query.guild) || (req.query && req.query.guildId) || (req.session && req.session.selectedGuild);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const locations = db.prepare('SELECT * FROM member_locations WHERE guild_id = ?').all(guildId);

    let membersById = new Map();
    if (locations.length > 0) {
      const botApiPort = process.env.BOT_API_PORT || 49605;
      const userIds = locations.map(loc => loc.user_id);
      const bridgeRes = await fetch(`http://127.0.0.1:${botApiPort}/guilds/${guildId}/members/fetch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds })
      }).catch(() => null);
      if (bridgeRes && bridgeRes.ok) {
        const members = await bridgeRes.json().catch(() => []);
        membersById = new Map(members.map(m => [m.id, m]));
      }
    }

    const formatted = locations.map(loc => {
      const member = membersById.get(loc.user_id);
      return {
        ...loc,
        username: member ? member.displayName : `Utilisateur (${loc.user_id})`,
        avatar: member ? member.avatarURL : 'https://cdn.discordapp.com/embed/avatars/0.png'
      };
    });

    res.json(formatted);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/map-locations/delete', async (req, res) => {
  try {
    const guildId = (req.body && req.body.guild) || (req.body && req.body.guildId) || (req.session && req.session.selectedGuild);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    if (!req.session.user) return res.status(401).json({ error: 'Non autorisé' });

    const { user_id } = req.body || {};
    if (!user_id) return res.status(400).json({ error: 'ID requis' });

    // Si l'utilisateur supprime sa propre localisation, on autorise directement.
    // Sinon, on vérifie qu'il dispose des droits d'administrateur.
    if (req.session.user.id !== user_id) {
      const botApiPort = process.env.BOT_API_PORT || 49605;
      const permRes = await fetch(`http://127.0.0.1:${botApiPort}/guilds/${guildId}/member-permissions/${req.session.user.id}`).catch(() => null);
      if (!permRes || !permRes.ok) return res.status(404).json({ error: 'Serveur introuvable' });
      const perms = await permRes.json().catch(() => null);
      if (!perms || !perms.found || (!perms.hasAdministrator && !perms.isOwner)) {
        return res.status(403).json({ error: 'Permission refusée (Administrateur requis pour supprimer la position des autres)' });
      }
    }

    db.prepare('DELETE FROM member_locations WHERE guild_id = ? AND user_id = ?').run(guildId, user_id);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/map-image', async (req, res) => {
  try {
    const { pt } = req.query;
    if (!pt) return res.status(400).send('Missing pt parameter');

    const yandexUrl = `https://static-maps.yandex.ru/1.x/?l=map&size=600,450&pt=${pt}`;
    
    const response = await fetch(yandexUrl);
    if (!response.ok) {
      return res.status(response.status).send('Error fetching map from provider');
    }

    res.setHeader('Content-Type', 'image/png');
    const buffer = await response.arrayBuffer();
    res.send(Buffer.from(buffer));
  } catch (error) {
    console.error('Error in /api/map-image:', error);
    res.status(500).send('Internal Server Error');
  }
});

// --- CONFIGURATION DU KARMA & RÉCOMPENSES ---

app.get('/api/config/karma', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const config = getKarmaConfig(guildId);
    res.json(config);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/karma', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { 
      is_active, 
      announce_rewards, 
      threshold_1, 
      xp_mult_1, 
      discount_1, 
      threshold_2, 
      xp_mult_2, 
      discount_2, 
      threshold_3, 
      xp_mult_3, 
      discount_3,
      auto_reset_enabled,
      reset_day,
      reset_hour
    } = req.body || {};

    updateKarmaConfig(guildId, {
      is_active: is_active ? 1 : 0,
      announce_rewards: announce_rewards ? 1 : 0,
      threshold_1: parseInt(threshold_1) || 20,
      xp_mult_1: parseFloat(xp_mult_1) || 1.2,
      discount_1: parseFloat(discount_1) || 5,
      threshold_2: parseInt(threshold_2) || 50,
      xp_mult_2: parseFloat(xp_mult_2) || 1.5,
      discount_2: parseFloat(discount_2) || 10,
      threshold_3: parseInt(threshold_3) || 100,
      xp_mult_3: parseFloat(xp_mult_3) || 2.0,
      discount_3: parseFloat(discount_3) || 20,
      auto_reset_enabled: auto_reset_enabled ? 1 : 0,
      reset_day: parseInt(reset_day) !== undefined ? parseInt(reset_day) : 1,
      reset_hour: parseInt(reset_hour) !== undefined ? parseInt(reset_hour) : 0
    });

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/karma/reset-now', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const result = resetGuildKarma(guildId);
    res.json({ success: true, message: `Karma réinitialisé avec succès (${result.changes} membres réinitialisés).` });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- CONFIGURATION DES FORUMS ILLIMITÉS ---

app.get('/api/config/unlimited-forums', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const channels = getUnlimitedForums(guildId);
    res.json({ channels });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/unlimited-forums', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { channels } = req.body || {};
    if (!Array.isArray(channels)) return res.status(400).json({ error: 'Channels must be an array' });

    updateUnlimitedForums(guildId, channels);
    
    // Déclencher le scan pour réouvrir sur-le-champ les fils archivés
    const botApiPort = process.env.BOT_API_PORT || 49605;
    fetch(`http://127.0.0.1:${botApiPort}/bot/forums/scan-reopen`, { method: 'POST' }).catch(() => {});

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- CONFIGURATION DE L'AUTO-THREAD ---

app.get('/api/config/autothread', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const channels = getAutoThreadChannels(guildId);
    res.json({ channels });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/autothread', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { channels } = req.body || {};
    if (!Array.isArray(channels)) return res.status(400).json({ error: 'Channels must be an array' });

    updateAutoThreadChannels(guildId, require('./utils/features/images').cleanChannels(channels));
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// --- CONFIGURATION D'ACTION OU VÉRITÉ ---

app.get('/api/config/action-verite', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const items = getActionVeriteItems(guildId);
    res.json(items);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/action-verite/add', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { type, category, content } = req.body || {};
    if (!type || !category || !content) return res.status(400).json({ error: 'Missing fields' });

    addActionVeriteItem(guildId, type, category, content.trim());
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/action-verite/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { id } = req.body || {};
    if (!id) return res.status(400).json({ error: 'ID requis' });

    deleteActionVeriteItem(guildId, id);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/config/action-verite/channels', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const config = getActionVeriteConfig(guildId);
    res.json(config);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/action-verite/channels', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { sfw_channel_id, nsfw_channel_id } = req.body || {};

    updateActionVeriteConfig(guildId, {
      sfw_channel_id: sfw_channel_id || null,
      nsfw_channel_id: nsfw_channel_id || null
    });

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- CONFIGURATION DU SYSTÈME DE TICKETS ---

app.get('/api/config/tickets', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const panels = getTicketPanels(guildId);
    const options = getTicketOptions(guildId);
    res.json({ panels, options });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/tickets/panel/add', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { title, description, color, thumbnail, selector_type, channel_id, image_url, allowed_options } = req.body || {};

    const result = addTicketPanel(guildId, {
      title: title || '🎫 Support / Tickets',
      description: description || '',
      color: color || '#5865F2',
      thumbnail: thumbnail ? 1 : 0,
      selector_type: selector_type || 'select',
      channel_id: channel_id || null,
      image_url: image_url || null,
      allowed_options: allowed_options || []
    });

    const panelId = result.lastInsertRowid;

    if (channel_id) {
      const sendRes = await sendTicketPanelViaBot(panelId);
      if (!sendRes.success) {
        return res.json({ success: true, panelId, warning: sendRes.error });
      }
    }

    res.json({ success: true, panelId });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/tickets/panel/update', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { id, title, description, color, thumbnail, selector_type, channel_id, image_url, allowed_options } = req.body || {};
    if (!id) return res.status(400).json({ error: 'Missing panel ID' });

    const panel = getTicketPanelById(guildId, id);
    if (!panel) return res.status(404).json({ error: 'Panneau introuvable sur ce serveur.' });
    updateTicketPanelById(guildId, id, {
      title: title || '🎫 Support / Tickets',
      description: description || '',
      color: color || '#5865F2',
      thumbnail: thumbnail ? 1 : 0,
      selector_type: selector_type || 'select',
      channel_id: channel_id || null,
      image_url: image_url || null,
      allowed_options: allowed_options || []
    });

    if (channel_id) {
      const sendRes = await sendTicketPanelViaBot(id, true);
      if (!sendRes.success) {
        return res.json({ success: true, warning: sendRes.error });
      }
    }

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// Endpoint pour forcer le renvoi de l'embed principal d'un panel de tickets dans le salon
app.post('/api/config/tickets/panel/resend', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { id } = req.body || {};
    if (!id) return res.status(400).json({ error: 'ID de panel requis' });

    const panel = getTicketPanelById(guildId, id);
    if (!panel) return res.status(404).json({ error: 'Panneau introuvable sur ce serveur.' });
    const sendRes = await sendTicketPanelViaBot(id, true);

    if (!sendRes.success) {
      return res.status(400).json({ error: sendRes.error });
    }

    res.json({ success: true, message: 'Embed principal renvoyé avec succès dans le salon !' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});


app.post('/api/config/tickets/panel/delete', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { id } = req.body || {};
    if (!id) return res.status(400).json({ error: 'Missing panel ID' });

    const panel = getTicketPanelById(guildId, id);
    if (!panel) return res.status(404).json({ error: 'Panneau introuvable sur ce serveur.' });
    if (panel.channel_id && panel.message_id) {
      const botApiPort = process.env.BOT_API_PORT || 49605;
      await fetch(`http://127.0.0.1:${botApiPort}/bot/tickets/panel/delete-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId, channelId: panel.channel_id, messageId: panel.message_id })
      }).catch(() => null);
    }

    deleteTicketPanel(guildId, id);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- CONFIGURATION MULTI-CLÉS ET PROVIDERS IA (GROQ & GEMINI) ---

app.get('/api/config/ai', (req, res) => {
  try {
    const { currentModels } = require('./utils/aiModels'), aiRoutes = require('./data/aiRoutes');
    res.json({ config: currentModels(getAiConfig()), qotdModes: require('./data/qotd').LABELS, usages: Object.entries(aiRoutes.USAGES).map(([key, u]) => ({ key, label: u.label, help: u.help, modes: u.modes, value: aiRoutes.modeOf(getAiConfig().routes, key) })), activeKeys: [...new Set(getAiKeys().filter(k => k.is_active === 1 && k.category !== 'vision' && k.category !== 'server').map(k => k.provider))] });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/config/ai/keys', (req, res) => {
  try {
    res.json({ keys: getAiKeys().map(maskAiKey) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/ai/keys/add', (req, res) => {
  try {
    const { provider, category, api_key, label } = req.body || {};
    if (!provider || !api_key) {
      return res.status(400).json({ error: 'Fournisseur et Clé API requis' });
    }

    addAiKey(provider, provider === 'nvidia' ? 'text' : category || 'all', api_key, label);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/ai/keys/update', (req, res) => {
  try {
    const { id, provider, category, api_key, label } = req.body || {};
    if (!id) return res.status(400).json({ error: 'ID de clé manquant' });

    const updates = {};
    if (provider) updates.provider = provider;
    if (category) updates.category = category;
    if (label !== undefined) updates.label = label;
    if (api_key) updates.api_key = api_key.trim();

    updateAiKey(id, updates);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/ai/keys/toggle', (req, res) => {
  try {
    const { id, is_active } = req.body || {};
    if (!id) return res.status(400).json({ error: 'ID de clé manquant' });

    updateAiKey(id, { is_active: is_active ? 1 : 0 });
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- API ROLE BOOSTERS ---

app.get('/api/config/role-boosters', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { getRoleBoosters } = require('./database/db');
    const boosters = getRoleBoosters(guildId);
    res.json(boosters);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/config/role-boosters/add', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { role_id, xp_multiplier, karma_multiplier, money_multiplier } = req.body || {};
    if (!role_id) return res.status(400).json({ error: 'Rôle requis' });

    const { addOrUpdateRoleBooster } = require('./database/db');
    addOrUpdateRoleBooster(guildId, role_id, xp_multiplier, karma_multiplier, money_multiplier);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/config/role-boosters/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { role_id } = req.body || {};
    if (!role_id) return res.status(400).json({ error: 'Rôle requis' });

    const { deleteRoleBooster } = require('./database/db');
    deleteRoleBooster(guildId, role_id);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// --- API INVITE TRACKER ---

app.get('/api/config/invites', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { getInviteConfig, getInviteLeaderboard } = require('./database/db');
    const config = getInviteConfig(guildId);
    const leaderboard = getInviteLeaderboard(guildId, 20);
    res.json({ config, leaderboard });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/config/invites', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { log_channel_id, enabled } = req.body || {};
    const { updateInviteConfig } = require('./database/db');
    updateInviteConfig(guildId, log_channel_id, enabled);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/config/ai/keys/delete', (req, res) => {
  try {
    const { id } = req.body || {};
    if (!id) return res.status(400).json({ error: 'ID de clé manquant' });

    deleteAiKey(id);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/ai/keys/test', async (req, res) => {
  try {
    const { id } = req.body || {};
    const saved = id ? getAiKeys().find(k => String(k.id) === String(id)) : null;
    const { provider, api_key } = saved || req.body || {};
    if (!provider || !api_key) {
      return res.status(400).json({ error: 'Fournisseur et Clé API requis' });
    }

    const { testAiKey } = require('./utils/aiManager');
    const result = await testAiKey(provider, api_key);
    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// Modèles Groq des actions 18+, pour tous les serveurs
const GROQ_MODEL = /^[\w.-]+(?:\/[\w.-]+)?$/;
app.get('/api/config/ai/nsfw', async (req, res) => {
  const { nsfwModels, listGroqModels } = require('./utils/aiManager');
  const available = await listGroqModels().then(list => ({ list }), error => ({ list: [], error: error.message }));
  res.json({ chosen: nsfwModels(), available: available.list, error: available.error });
});
app.post('/api/config/ai/nsfw', (req, res) => {
  const models = [...new Set((Array.isArray(req.body?.models) ? req.body.models : []).filter(Boolean))];
  if (!models.length || models.length > 4 || models.some(m => typeof m !== 'string' || m.length > 80 || !GROQ_MODEL.test(m))) return res.status(400).json({ error: 'Choisissez au moins un modèle.' });
  updateAiConfig(null, { nsfw_models: JSON.stringify(models) });
  res.json({ success: true });
});
app.post('/api/config/ai/nsfw/test', async (req, res) => {
  const model = String(req.body?.model || '');
  if (!GROQ_MODEL.test(model)) return res.status(400).json({ error: 'Modèle inconnu.' });
  try { res.json(await require('./utils/aiManager').testNsfwModel(model)); } catch (error) { res.status(502).json({ error: error.message }); }
});

// IA de la question du jour, pour tous les serveurs
app.post('/api/config/ai/qotd', (req, res) => {
  const mode = String(req.body?.qotd_provider || '');
  if (!require('./data/qotd').LABELS.some(([key]) => key === mode)) return res.status(400).json({ error: 'IA de la question du jour inconnue' });
  updateAiConfig(null, { qotd_provider: mode });
  res.json({ success: true });
});
// Essai : écrit une question sans la publier ni l'enregistrer
app.post('/api/config/ai/qotd/test', async (req, res) => {
  try {
    const mode = String(req.body?.qotd_provider || '');
    if (!Object.hasOwn(require('./data/qotd').PROVIDERS, mode)) return res.status(400).json({ error: 'IA inconnue' });
    res.json(await require('./utils/features/qotd').writeWithAi(getReqGuildId(req) || '0', { provider: mode, theme: '' }));
  } catch (error) { res.status(502).json({ error: error.message }); }
});

app.post('/api/config/ai/config/update', (req, res) => {
  try {
    const { routes, groq_text_model, groq_vision_model, groq_server_model, gemini_model } = req.body || {};
    let cleaned;
    try { cleaned = routes && require('./data/aiRoutes').cleanRoutes(routes); } catch (error) { return res.status(400).json({ error: error.message }); }
    updateAiConfig(null, {
      ...(cleaned ? { routes: JSON.stringify(cleaned) } : {}),
      groq_text_model: groq_text_model || 'openai/gpt-oss-120b',
      groq_vision_model: groq_vision_model || 'qwen/qwen3.8-27b',
      groq_server_model: groq_server_model || 'openai/gpt-oss-120b',
      gemini_model: gemini_model || 'gemini-3.5-flash-lite'
    });
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// Obtenir les configurations de gains pour toutes les actions
app.get('/api/config/action-rewards', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const fs = require('fs');
    const path = require('path');
    const actionsDir = path.join(__dirname, 'commands/actions');
    const actionFiles = fs.existsSync(actionsDir) ? fs.readdirSync(actionsDir).filter(f => f.endsWith('.js')) : [];
    const actionNames = actionFiles.map(f => f.replace('.js', ''));

    const { getActionReward } = require('./database/db');
    const rewards = actionNames.map(name => getActionReward(guildId, name));

    res.json(rewards);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// Mettre à jour les gains d'une action
app.post('/api/config/action-rewards', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { action_name, min_money, max_money, min_karma, max_karma, success_rate } = req.body || {};
    if (!action_name) return res.status(400).json({ error: 'Nom de l\'action requis' });

    const { updateActionReward } = require('./database/db');
    updateActionReward(guildId, action_name, {
      min_money: parseInt(min_money) || 0,
      max_money: parseInt(max_money) || 0,
      min_karma: parseInt(min_karma) || 0,
      max_karma: parseInt(max_karma) || 0,
      success_rate: success_rate !== undefined && success_rate !== null ? parseFloat(success_rate) : 10
    });

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/tickets/options/add', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { id, label, value, emoji, button_style, category_id, required_role_id, support_roles, ping_users, description, menu_description, member_roles_add, member_roles_remove, certify_roles_add, certify_roles_remove, show_member_button, show_certify_button, require_age_verification, min_age_required, age_verified_role_id, age_verification_log_channel } = req.body || {};
    if (!label || !value) return res.status(400).json({ error: 'Libellé et valeur requis' });

    const optionData = {
      label,
      value: value.toLowerCase().replace(/[^a-z0-9_]/g, ''),
      emoji: emoji || null,
      button_style: button_style || 'Primary',
      category_id: category_id || null,
      required_role_id: required_role_id || null,
      support_roles: Array.isArray(support_roles) ? support_roles : [],
      ping_users: Array.isArray(ping_users) ? ping_users : [],
      description: description || null,
      menu_description: menu_description || null,
      member_roles_add: Array.isArray(member_roles_add) ? member_roles_add : [],
      member_roles_remove: Array.isArray(member_roles_remove) ? member_roles_remove : [],
      certify_roles_add: Array.isArray(certify_roles_add) ? certify_roles_add : [],
      certify_roles_remove: Array.isArray(certify_roles_remove) ? certify_roles_remove : [],
      show_member_button: (show_member_button === true || show_member_button === 1 || show_member_button === 'true') ? 1 : 0,
      show_certify_button: (show_certify_button === true || show_certify_button === 1 || show_certify_button === 'true') ? 1 : 0,
      require_age_verification: (require_age_verification === true || require_age_verification === 1 || require_age_verification === 'true') ? 1 : 0,
      min_age_required: parseInt(min_age_required) || 18,
      age_verified_role_id: age_verified_role_id || null,
      age_verification_log_channel: age_verification_log_channel || null
    };

    if (id) {
      const { updateTicketOption } = require('./database/db');
      updateTicketOption(guildId, id, optionData);
    } else {
      addTicketOption(guildId, optionData);
    }

    // Mettre à jour les panels existants s'ils sont déjà envoyés
    const panels = getTicketPanels(guildId);
    for (const p of panels) {
      if (p.channel_id) {
        await sendTicketPanelViaBot(p.id, true).catch(console.error);
      }
    }

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/tickets/options/delete', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { id } = req.body || {};
    if (!id) return res.status(400).json({ error: 'ID requis' });

    deleteTicketOption(guildId, id);

    // Mettre à jour les panels existants
    const panels = getTicketPanels(guildId);
    for (const p of panels) {
      if (p.channel_id) {
        await sendTicketPanelViaBot(p.id, true).catch(console.error);
      }
    }

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- ROUTES WEBAPP VÉRIFICATION D'ÂGE ---

app.get('/api/verify-age/session', (req, res) => {
  try {
    const token = req.query.token;
    if (!token) return res.status(400).json({ error: 'Jeton de vérification manquant' });

    const { getAgeVerificationSession } = require('./database/db');
    const session = getAgeVerificationSession(token);
    if (!session) return res.status(404).json({ error: 'Session de vérification introuvable ou expirée' });

    res.json({
      id: session.id,
      guild_id: session.guild_id,
      user_id: session.user_id,
      min_age: session.min_age || 18,
      status: session.status
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/verify-age.html', (req, res) => {
  res.sendFile(path.join(__dirname, '../public2/verify-age.html'));
});

app.get('/verify-age', (req, res) => {
  res.sendFile(path.join(__dirname, '../public2/verify-age.html'));
});

app.post('/api/verify-age/process', async (req, res) => {
  try {
    const { token, method, image, birthDate } = req.body || {};
    if (!token) return res.status(400).json({ error: 'Jeton de vérification requis' });
    if (!method || !['facial', 'document'].includes(method)) return res.status(400).json({ error: 'Méthode de vérification invalide' });

    const { getAgeVerificationSession, completeAgeVerification, db } = require('./database/db');
    const session = getAgeVerificationSession(token);
    if (!session) return res.status(404).json({ error: 'Session introuvable ou expirée' });
    if (session.status === 'verified') return res.status(400).json({ error: 'Vérification déjà effectuée' });

    const minAge = session.min_age || 18;
    if (!image || typeof image !== 'string' || image.length < 500) {
      return res.status(400).json({ error: 'Image invalide ou incomplète. Veuillez soumettre une photo nette.' });
    }

    const { analyzeAgeWithAi } = require('./utils/aiManager');
    const aiAnalysis = await analyzeAgeWithAi(image, method, minAge, birthDate);
    const estimatedAge = aiAnalysis.age;

    if (!aiAnalysis.isAdult || estimatedAge < minAge) {
      return res.status(400).json({ error: `Vérification non validée : Âge estimé ${estimatedAge} ans (Seuil requis : ${minAge} ans). ${aiAnalysis.reason}` });
    }

    const activeTicket = db.prepare('SELECT option_id FROM active_tickets WHERE channel_id = ?').get(session.channel_id);
    let roleIdToAssign = null;
    let logChannelId = null;
    if (activeTicket && activeTicket.option_id) {
      const opt = db.prepare('SELECT age_verified_role_id, age_verification_log_channel FROM ticket_options WHERE id = ?').get(activeTicket.option_id);
      if (opt) {
        if (opt.age_verified_role_id) roleIdToAssign = opt.age_verified_role_id;
        if (opt.age_verification_log_channel) logChannelId = opt.age_verification_log_channel;
      }
    }

    completeAgeVerification(token, method, estimatedAge);

    const botApiPort = process.env.BOT_API_PORT || 49605;
    await fetch(`http://127.0.0.1:${botApiPort}/bot/age-verification-completed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guildId: session.guild_id,
        userId: session.user_id,
        channelId: session.channel_id,
        method,
        estimatedAge,
        roleIdToAssign,
        logChannelId
      })
    }).catch(() => null);

    res.json({ success: true, age: estimatedAge, message: 'Vérification d\'âge réussie ! Vous pouvez retourner sur Discord.' });
  } catch (err) {
    console.error('Erreur verify-age process:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/emojis', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const bridgeRes = await fetch(`http://127.0.0.1:${botApiPort}/guilds/${guildId}/emojis`).catch(() => null);
    if (!bridgeRes) return res.status(502).json({ error: "Le bot n'est pas joignable" });
    const data = await bridgeRes.json().catch(() => null);
    if (!bridgeRes.ok) return res.status(bridgeRes.status).json(data || { error: 'Erreur du bot' });

    res.json(data);
  } catch (error) {
    console.error('Erreur GET /api/emojis:', error);
    res.status(500).json({ error: error.message });
  }
});

// Thèmes par rôle
app.get('/api/config/role-themes', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { getRoleThemes } = require('./database/db');
    const themes = getRoleThemes(guildId);
    res.json(themes);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/role-themes/add', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { role_id, theme_name } = req.body || {};
    if (!role_id || !theme_name) return res.status(400).json({ error: 'Rôle et Thème requis' });

    const { addRoleTheme } = require('./database/db');
    addRoleTheme(guildId, role_id, theme_name);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/role-themes/delete', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { role_id, theme_name } = req.body || {};
    if (!role_id) return res.status(400).json({ error: 'Rôle requis' });

    const { deleteRoleTheme } = require('./database/db');
    deleteRoleTheme(guildId, role_id, theme_name);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// Assistant IA d'Administration (avec suivi de conversation par session)
app.post('/api/ai/chat', async (req, res) => {
  try {
    if (!req.session || !req.session.user || !req.session.user.id) {
      return res.status(401).json({ error: "Vous devez être connecté à Discord pour utiliser l'assistant IA." });
    }

    // Récupérer le guildId soit depuis la requête, soit depuis la session, soit le 1er serveur géré
    let guildId = req.body.guildId || req.session.selectedGuild;
    if (!guildId && req.session.user.guilds && req.session.user.guilds.length > 0) {
      guildId = req.session.user.guilds[0].id;
    }

    if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné.' });

    const botApiPort = process.env.BOT_API_PORT || 49605;

    // Sécurité : Vérification souple Administrateur / Propriétaire (compatibilité IP Publique & OAuth2)
    let isAuthorized = false;
    if (req.session.user.guilds) {
      const gObj = req.session.user.guilds.find(g => g.id === guildId);
      if (gObj && (gObj.owner || (gObj.permissions & 0x8) === 0x8 || (gObj.permissions & 0x20) === 0x20)) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      const permRes = await fetch(`http://127.0.0.1:${botApiPort}/guilds/${guildId}/member-permissions/${req.session.user.id}`).catch(() => null);
      if (!permRes || !permRes.ok) return res.status(404).json({ error: 'Serveur Discord non trouvé.' });
      const perms = await permRes.json().catch(() => null);
      if (perms && (perms.isOwner || perms.hasAdministrator || perms.hasManageGuild)) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return res.status(403).json({ error: "L'assistant IA est accessible uniquement aux Administrateurs et au Propriétaire du serveur." });
    }

    const { message } = req.body || {};
    if (!message) return res.status(400).json({ error: 'Message requis' });

    // Initialiser et mettre à jour l'historique de conversation de l'IA pour cette session
    req.session.aiChatHistory = req.session.aiChatHistory || [];
    req.session.aiChatHistory.push({ role: 'user', content: message });

    // Limiter aux 12 derniers messages (6 échanges)
    if (req.session.aiChatHistory.length > 12) {
      req.session.aiChatHistory = req.session.aiChatHistory.slice(-12);
    }

    const aiBridgeRes = await fetch(`http://127.0.0.1:${botApiPort}/bot/ai/process-command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, userId: req.session.user.id, message, history: req.session.aiChatHistory })
    }).catch(() => null);
    if (!aiBridgeRes) return res.status(502).json({ error: "Le bot n'est pas joignable" });
    const result = await aiBridgeRes.json().catch(() => null);
    if (!aiBridgeRes.ok) return res.status(aiBridgeRes.status).json(result || { error: 'Erreur du bot' });

    if (result && result.reply) {
      const cleanReplyForHistory = result.reply.replace(/\[ACTIONS_START\][\s\S]*?\[ACTIONS_END\]/g, '').trim();
      req.session.aiChatHistory.push({ role: 'assistant', content: cleanReplyForHistory });
    }

    res.json(result);
  } catch (error) {
    console.error('Erreur /api/ai/chat:', error);
    res.status(500).json({ error: error.message });
  }
});

// Accès au dashboard pour des rôles ou des membres précis
const SNOWFLAKE_LIST = value => [...new Set((Array.isArray(value) ? value : []).map(String).filter(id => /^\d{15,21}$/.test(id)))].slice(0, 100);
app.get('/api/access', async (req, res) => {
  const { getPermissionsConfig } = require('./database/db');
  const { parseIds, getAccess } = require('./utils/dashboardAuth');
  const guildId = getReqGuildId(req);
  const config = getPermissionsConfig(guildId);
  const access = await getAccess(req.session.user.id, guildId);
  res.json({ roles: parseIds(config.dashboard_roles), users: parseIds(config.dashboard_users), canEdit: Boolean(access?.native) });
});
app.post('/api/access', (req, res) => {
  const { db, getPermissionsConfig } = require('./database/db');
  const guildId = getReqGuildId(req);
  getPermissionsConfig(guildId);
  db.prepare('UPDATE permissions_config SET dashboard_roles = ?, dashboard_users = ? WHERE guild_id = ?')
    .run(JSON.stringify(SNOWFLAKE_LIST(req.body.roles)), JSON.stringify(SNOWFLAKE_LIST(req.body.users)), guildId);
  require('./utils/dashboardAuth').clearPermissionCache();
  res.json({ success: true });
});

// Réorganisation du serveur : le bot vérifie lui-même que la personne est administratrice
const forwardReorg = (method, action) => async (req, res) => {
  const identity = { guildId: getReqGuildId(req), userId: req.session.user.id };
  const url = `http://127.0.0.1:${process.env.BOT_API_PORT || 49605}/bot/reorg/${action}`;
  const answer = await (method === 'GET'
    ? fetch(`${url}?${new URLSearchParams(identity)}`)
    : fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...req.body, ...identity }) })
  ).catch(() => null);
  if (!answer) return res.status(502).json({ error: 'Le bot ne répond pas.' });
  res.status(answer.status).json(await answer.json().catch(() => ({ error: 'Réponse invalide du bot.' })));
};
app.get('/api/reorg/status', forwardReorg('GET', 'status'));
app.post('/api/reorg/plan', forwardReorg('POST', 'plan'));
app.get('/api/reorg/plan-status', forwardReorg('GET', 'plan-status'));
app.post('/api/reorg/apply', forwardReorg('POST', 'apply'));
app.post('/api/reorg/restore', forwardReorg('POST', 'restore'));

// Endpoint pour réinitialiser la mémoire de conversation de l'IA
app.post('/api/ai/reset', (req, res) => {
  req.session.aiChatHistory = [];
  res.json({ success: true });
});

// Rôle « pas de ping dans les actions »
app.get('/api/config/action-no-ping', (req, res) => {
  const guildId = getReqGuildId(req);
  if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné.' });
  res.json({ roleId: require('./utils/actionPing').getNoPingRole(guildId) });
});
app.post('/api/config/action-no-ping', (req, res) => {
  const guildId = getReqGuildId(req);
  if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné.' });
  try {
    require('./utils/actionPing').setNoPingRole(guildId, String(req.body?.roleId || '') || null);
    res.json({ success: true });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

// --- ANNIVERSAIRES ---
const birthdayRoute = handler => async (req, res) => {
  const guildId = getReqGuildId(req);
  if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné.' });
  try { res.json(await handler(guildId, req.body || {}, require('./utils/birthdays'))); } catch (error) { res.status(400).json({ error: error.message }); }
};

app.get('/api/birthdays', birthdayRoute((guildId, _, B) => ({ config: B.getConfig(guildId), birthdays: B.upcoming(B.getBirthdays(guildId)) })));
app.post('/api/birthdays/config', birthdayRoute((guildId, body, B) => { B.saveConfig(guildId, body); return { success: true }; }));
app.post('/api/birthdays/set', birthdayRoute((guildId, body, B) => {
  if (!/^\d{17,20}$/.test(body.userId || '')) throw new Error('Choisissez un membre.');
  B.setBirthday(guildId, body.userId, body.day, body.month, body.year, 'staff');
  return { success: true };
}));
app.post('/api/birthdays/remove', birthdayRoute((guildId, body, B) => ({ success: B.removeBirthday(guildId, String(body.userId || '')) })));
app.post('/api/birthdays/import', birthdayRoute(async (guildId, body) => {
  const response = await fetch(`http://127.0.0.1:${process.env.BOT_API_PORT || 49605}/bot/birthdays/import`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guildId, text: String(body.text || '').slice(0, 50000) })
  }).catch(() => { throw new Error('Le bot ne répond pas.'); });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Import impossible.');
  return result;
}));

// --- ANIMATION : pépites, question du jour, concours, sondages, vocal à la demande ---
const featureRoute = handler => async (req, res) => {
  const guildId = getReqGuildId(req);
  if (!guildId) return res.status(400).json({ error: 'Aucun serveur sélectionné.' });
  try { res.json(await handler(guildId, req.body || {}, req)); } catch (error) { res.status(400).json({ error: error.message }); }
};
const askBot = async (path, body, timeoutMs = 90000) => {
  const response = await fetch(`http://127.0.0.1:${process.env.BOT_API_PORT || 49605}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) }).catch(() => { throw new Error('Le bot ne répond pas.'); });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Action impossible.');
  return result;
};
const featureDetails = (guildId, feature) => {
  if (feature === 'qotd') return require('./utils/features/qotd').list(guildId);
  if (feature === 'giveaways') return require('./utils/features/giveaways').list(guildId);
  if (feature === 'polls') return require('./utils/features/polls').list(guildId);
  if (feature === 'moderation') return require('./utils/features/moderation').list(guildId);
  if (feature === 'cooldowns' || feature === 'failures') return { actions: require('./utils/features/cooldowns').actionNames() };
  return null;
};
const guildFeature = name => {
  if (!Object.hasOwn(require('./utils/features/config').FEATURES, name)) throw new Error('Fonction inconnue.');
  return name;
};
app.get('/api/features/:feature', featureRoute(async (guildId, _, req) => {
  const { FEATURES, getFeature } = require('./utils/features/config'), feature = guildFeature(req.params.feature);
  const details = featureDetails(guildId, feature);
  if (feature === 'moderation' && details.cases.length) {
    // Pseudos demandés au bot ; sans réponse, la page affiche les identifiants
    details.names = await askBot('/bot/features/action', { guildId, action: 'member-names', data: { ids: details.cases.map(c => c.user_id) } }, 8000).then(r => r.message, () => ({}));
  }
  return { schema: FEATURES[feature], config: getFeature(guildId, feature), details };
}));
app.post('/api/features/qotd/add', featureRoute((guildId, body) => {
  const { addMany } = require('./utils/features/qotd');
  const lines = String(body.text || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 100);
  if (!lines.length) throw new Error('Écrivez au moins une question.');
  const { added, known } = addMany(guildId, lines);
  return { message: `${added} question(s) ajoutée(s).${known ? ` ${known} déjà connue(s), laissée(s) de côté.` : ''}` };
}));
app.post('/api/features/moderation/remove', featureRoute((guildId, body) => { require('./utils/features/moderation').removeCase(guildId, String(body.ref || '')); return { message: 'Ligne retirée du dossier.' }; }));
app.post('/api/features/cooldowns/reset', featureRoute(guildId => { require('./utils/features/cooldowns').reset(guildId); return { message: 'Toutes les attentes en cours sont effacées.' }; }));
app.post('/api/features/qotd/remove', featureRoute((guildId, body) => ({ success: require('./utils/features/qotd').remove(guildId, body.id) })));
app.post('/api/features/:feature/action', featureRoute((guildId, body, req) => askBot('/bot/features/action', { guildId, action: body.action, data: body.data, userId: req.session.user.id })));
app.post('/api/features/:feature', featureRoute((guildId, body, req) => ({ config: require('./utils/features/config').saveFeature(guildId, guildFeature(req.params.feature), body.config) })));

// Sauvegarde du bot (propriétaire seulement, voir dashboardAuth)
const backupRoute = handler => async (req, res) => { try { res.json(await handler(req.body || {})); } catch (error) { res.status(400).json({ error: error.message }); } };
app.get('/api/backup', backupRoute(() => {
  const { BACKUP, getFeature } = require('./utils/features/config');
  return { schema: BACKUP, config: getFeature(null, 'backup'), details: require('./utils/features/backup').status() };
}));
app.post('/api/backup', backupRoute(body => ({ config: require('./utils/features/config').saveFeature(null, 'backup', body.config) })));
app.post('/api/backup/run', backupRoute(() => askBot('/bot/backup', {}, 300000)));

// Configuration des rappels de Bump
app.get('/api/config/bump', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { getBumpConfig } = require('./database/db');
    const config = getBumpConfig(guildId);
    res.json(config);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/config/bump', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { reminder_channel, reminder_role } = req.body || {};
    const { updateBumpConfig } = require('./database/db');
    
    updateBumpConfig(guildId, reminder_channel, reminder_role);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// --- ENDPOINTS STAR DE LA SEMAINE ---
app.get('/api/star/config', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { getStarConfig } = require('./database/db');
    const config = getStarConfig(guildId);
    res.json(config);
  } catch (error) {
    console.error('Error getting star config:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/star/config', (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { updateStarConfig } = require('./database/db');
    const updated = updateStarConfig(guildId, req.body);
    res.json({ success: true, config: updated });
  } catch (error) {
    console.error('Error updating star config:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/star/leaderboard', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const { getStarConfig, getStarWeeklyLeaderboard, getCurrentWeekIdentifier } = require('./database/db');
    const config = getStarConfig(guildId);
    const weekId = getCurrentWeekIdentifier();
    const rawLeaderboard = getStarWeeklyLeaderboard(guildId, weekId, 15);

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const response = await fetch(`http://127.0.0.1:${botApiPort}/guilds/${guildId}/members`).catch(() => null);
    const members = response && response.ok ? await response.json() : [];
    const membersMap = new Map(members.map(m => [m.id, m]));

    const leaderboard = rawLeaderboard.map(r => {
      const m = membersMap.get(r.user_id);
      return {
        ...r,
        displayName: m ? m.displayName : `Membre (${r.user_id.substring(0, 6)}...)`,
        name: m ? m.name : r.user_id
      };
    });

    let currentStarMember = null;
    if (config.current_star_user_id) {
      const m = membersMap.get(config.current_star_user_id);
      currentStarMember = {
        userId: config.current_star_user_id,
        displayName: m ? m.displayName : config.current_star_user_id
      };
    }

    res.json({
      weekId,
      currentStar: currentStarMember,
      leaderboard
    });
  } catch (error) {
    console.error('Error getting star leaderboard:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/star/force-election', async (req, res) => {
  try {
    const guildId = getReqGuildId(req);
    if (!guildId) return res.status(400).json({ error: 'No guild selected' });

    const botApiPort = process.env.BOT_API_PORT || 49605;
    const bridgeRes = await fetch(`http://127.0.0.1:${botApiPort}/bot/star/force-election`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId })
    }).catch(() => null);
    if (!bridgeRes) return res.status(502).json({ error: "Le bot n'est pas joignable" });
    const data = await bridgeRes.json().catch(() => null);
    if (!bridgeRes.ok) return res.status(bridgeRes.status).json(data || { error: 'Erreur du bot' });

    res.json(data);
  } catch (error) {
    console.error('Error forcing star election:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = app;

// Le bot principal importe ce module pour réutiliser l'application Express.
// Le serveur autonome ne doit démarrer que lorsque ce fichier est l'entrée PM2.
if (require.main === module) {
  const server2 = app.listen(PORT, '0.0.0.0', async () => {
    console.log(`✓ Dashboard premium running on port ${PORT}`);
    try {
      const ipRes = await fetch('https://api.ipify.org?format=json').then(r => r.json());
      if (ipRes && ipRes.ip) {
        console.log(`🔗 Lien d'accès externe (IP publique) : http://${ipRes.ip}:${PORT}`);
        console.log(`💡 Note : Pour que ce lien fonctionne depuis l'extérieur de votre réseau, vous devez rediriger le port ${PORT} vers l'IP locale de votre machine (192.168.1.133) dans la configuration de votre box internet.`);
      }
    } catch (err) {
      console.log("Impossible de récupérer automatiquement l'IP publique (pas de connexion internet ou API inaccessible).");
    }
  });
  server2.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} déjà utilisé ; le dashboard autonome ne peut pas démarrer.`);
    } else {
      console.error('Erreur serveur dashboard2:', err);
    }
  });
}
