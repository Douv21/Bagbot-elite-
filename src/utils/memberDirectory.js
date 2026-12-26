const { ChannelType } = require('discord.js');
const { db } = require('../database/db');

db.prepare(`
  CREATE TABLE IF NOT EXISTS known_members (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT,
    display_name TEXT,
    global_name TEXT,
    in_guild INTEGER DEFAULT 1,
    updated_at INTEGER,
    PRIMARY KEY (guild_id, user_id)
  )
`).run();
db.prepare('CREATE INDEX IF NOT EXISTS idx_known_members_guild ON known_members (guild_id, username, display_name)').run();

// Historique de tous les pseudos vus pour un membre (pour le retrouver même s'il en a changé)
db.prepare(`
  CREATE TABLE IF NOT EXISTS known_member_names (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    seen_at INTEGER,
    PRIMARY KEY (guild_id, user_id, name)
  )
`).run();
const nameStmt = db.prepare('INSERT OR IGNORE INTO known_member_names (guild_id, user_id, name, seen_at) VALUES (?, ?, ?, ?)');

// Salons choisis dans le dashboard pour /nettoyer-membre
db.prepare(`
  CREATE TABLE IF NOT EXISTS member_cleanup_config (
    guild_id TEXT PRIMARY KEY,
    channel_ids TEXT
  )
`).run();

const upsertStmt = db.prepare(`
  INSERT INTO known_members (guild_id, user_id, username, display_name, global_name, in_guild, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(guild_id, user_id) DO UPDATE SET
    username = COALESCE(excluded.username, known_members.username),
    display_name = COALESCE(excluded.display_name, known_members.display_name),
    global_name = COALESCE(excluded.global_name, known_members.global_name),
    in_guild = excluded.in_guild,
    updated_at = excluded.updated_at
`);

function extractNames(userOrMember) {
  const user = userOrMember?.user || userOrMember;
  const userId = user?.id || userOrMember?.id;
  const username = user?.username || null;
  const globalName = user?.globalName || null;
  const displayName = userOrMember?.displayName || userOrMember?.nickname || globalName || username || null;
  return { userId, username, displayName, globalName };
}

function upsertKnownMember(guildId, userOrMember, inGuild = 1) {
  if (!guildId || !userOrMember) return;
  const { userId, username, displayName, globalName } = extractNames(userOrMember);
  if (!userId || userOrMember?.bot || userOrMember?.user?.bot) return;
  const now = Math.floor(Date.now() / 1000);
  upsertStmt.run(guildId, userId, username, displayName, globalName, inGuild ? 1 : 0, now);
  rememberNames(guildId, userId, [username, displayName, globalName], now);
}

function rememberNames(guildId, userId, names, now = Math.floor(Date.now() / 1000)) {
  for (const n of new Set(names.filter(Boolean).map(x => String(x).trim()).filter(Boolean))) {
    try { nameStmt.run(guildId, userId, n.slice(0, 100), now); } catch (_) { /* ignore */ }
  }
}

const syncTx = db.transaction((guildId, members) => {
  const now = Math.floor(Date.now() / 1000);
  for (const m of members.values()) {
    if (!m || m.user?.bot) continue;
    const { userId, username, displayName, globalName } = extractNames(m);
    if (!userId) continue;
    upsertStmt.run(guildId, userId, username, displayName, globalName, 1, now);
    rememberNames(guildId, userId, [username, displayName, globalName], now);
  }
});

function syncGuildMembers(guild) {
  if (!guild || !guild.members?.cache) return;
  try {
    syncTx(guild.id, guild.members.cache);
  } catch (e) {
    console.warn('[MemberDirectory] syncGuildMembers error:', e.message);
  }
}

function markMemberLeft(member) {
  if (!member || !member.guild) return;
  try {
    upsertKnownMember(member.guild.id, member, 0);
  } catch (e) {
    console.warn('[MemberDirectory] markMemberLeft error:', e.message);
  }
}

function getConfiguredMediaChannelIds(guildId) {
  if (!guildId) return [];
  const row = db.prepare('SELECT selfie_channels, nude_channels FROM star_config WHERE guild_id = ?').get(guildId);
  if (!row) return [];
  const raw = [row.selfie_channels || '', row.nude_channels || ''].join(',');
  const ids = raw
    .split(',')
    .map(s => s.trim())
    .filter(s => /^\d{17,20}$/.test(s));
  return [...new Set(ids)];
}

function getCleanupChannelIds(guildId) {
  if (!guildId) return [];
  const row = db.prepare('SELECT channel_ids FROM member_cleanup_config WHERE guild_id = ?').get(guildId);
  return String(row?.channel_ids || '').split(',').map(x => x.trim()).filter(x => /^\d{17,20}$/.test(x));
}

function setCleanupChannelIds(guildId, ids) {
  const clean = [...new Set((ids || []).map(String).filter(x => /^\d{17,20}$/.test(x)))];
  db.prepare('INSERT INTO member_cleanup_config (guild_id, channel_ids) VALUES (?, ?) ON CONFLICT(guild_id) DO UPDATE SET channel_ids = excluded.channel_ids')
    .run(guildId, clean.join(','));
  return clean;
}

/** Tous les fils archivés d'un salon (publics et privés), page par page. */
async function fetchAllArchived(ch, add) {
  for (const type of ['public', 'private']) {
    let before;
    for (let page = 0; page < 50; page++) {
      const res = await ch.threads.fetchArchived({ type, limit: 100, ...(before ? { before } : {}) }).catch(() => null);
      if (!res?.threads?.size) break;
      res.threads.forEach(add);
      if (!res.hasMore) break;
      before = res.threads.last()?.id;
    }
  }
}

async function collectConfiguredChannels(guild, channelIds = null) {
  const ids = channelIds || getConfiguredMediaChannelIds(guild.id);
  const channels = [];
  const seen = new Set();

  const add = ch => {
    if (!ch || seen.has(ch.id)) return;
    if (typeof ch.messages?.fetch !== 'function') return;
    seen.add(ch.id);
    channels.push(ch);
  };

  for (const id of ids) {
    const ch = guild.channels.cache.get(id) || await guild.channels.fetch(id).catch(() => null);
    if (!ch) continue;
    if (
      ch.type === ChannelType.GuildText ||
      ch.type === ChannelType.GuildAnnouncement ||
      ch.type === ChannelType.GuildVoice ||
      ch.type === ChannelType.GuildStageVoice ||
      ch.isThread?.()
    ) {
      add(ch);
    }
    if (ch.threads) {
      const act = await ch.threads.fetchActive().catch(() => null);
      if (act?.threads) act.threads.forEach(add);
      await fetchAllArchived(ch, add);
    }
  }

  return { rootIds: ids, channels };
}

async function seedMediaChannelsAuthors(guild, pagesPerChannel = 2) {
  if (!guild) return;
  try {
    const { channels } = await collectConfiguredChannels(guild);
    for (const ch of channels) {
      let before = undefined;
      for (let p = 0; p < pagesPerChannel; p++) {
        const batch = await ch.messages.fetch({ limit: 100, ...(before ? { before } : {}) }).catch(() => null);
        if (!batch || batch.size === 0) break;
        for (const msg of batch.values()) {
          if (msg.author && !msg.author.bot) {
            const inGuild = guild.members.cache.has(msg.author.id) ? 1 : 0;
            upsertKnownMember(guild.id, msg.member || msg.author, inGuild);
          }
        }
        before = batch.last()?.id;
        if (batch.size < 100) break;
      }
    }
  } catch (e) {
    console.warn('[MemberDirectory] seedMediaChannelsAuthors error:', e.message);
  }
}

function searchMembersByQuery(guild, query) {
  if (!guild) return [];
  const q = String(query || '').trim().toLowerCase();
  const byId = new Map();

  // 1. Membres actuellement sur le serveur (cache)
  for (const m of guild.members.cache.values()) {
    if (!m || m.user?.bot) continue;
    const username = m.user?.username || '';
    const globalName = m.user?.globalName || '';
    const displayName = m.displayName || globalName || username;
    byId.set(m.id, { userId: m.id, username, displayName, globalName, inGuild: true });
  }

  // 2. Membres enregistrés en base (y compris ceux partis du serveur)
  const dbRows = db.prepare('SELECT user_id, username, display_name, global_name, in_guild FROM known_members WHERE guild_id = ?').all(guild.id);
  for (const r of dbRows) {
    if (!byId.has(r.user_id)) {
      byId.set(r.user_id, {
        userId: r.user_id,
        username: r.username || '',
        displayName: r.display_name || r.global_name || r.username || r.user_id,
        globalName: r.global_name || '',
        inGuild: false
      });
    }
  }

  // 3. Membres bannis en cache
  if (guild.bans?.cache) {
    for (const b of guild.bans.cache.values()) {
      const u = b.user;
      if (!u || u.bot || byId.has(u.id)) continue;
      byId.set(u.id, {
        userId: u.id,
        username: u.username || '',
        displayName: u.globalName || u.username || u.id,
        globalName: u.globalName || '',
        inGuild: false
      });
    }
  }

  // 4. Anciens pseudos
  const history = new Map();
  for (const r of db.prepare('SELECT user_id, name FROM known_member_names WHERE guild_id = ?').all(guild.id)) {
    if (!history.has(r.user_id)) history.set(r.user_id, []);
    history.get(r.user_id).push(r.name);
  }

  const results = [];
  for (const item of byId.values()) {
    const past = history.get(item.userId) || [];
    const fields = [item.displayName, item.username, item.globalName, item.userId, ...past].map(s => String(s || '').toLowerCase());
    const current = [item.displayName, item.username, item.globalName].map(s => String(s || '').toLowerCase());
    if (q && !current.some(f => f.includes(q))) {
      const old = past.find(n => n.toLowerCase().includes(q));
      if (old) item.formerName = old;
    }
    if (!q || fields.some(f => f.includes(q))) {
      let score = 2;
      if (q && fields.some(f => f === q)) score = 0;
      else if (q && fields.some(f => f.startsWith(q))) score = 1;
      results.push({ ...item, score });
    }
  }

  results.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    if (a.inGuild !== b.inGuild) return a.inGuild ? -1 : 1;
    return String(a.displayName).localeCompare(String(b.displayName));
  });

  return results.slice(0, 25);
}

module.exports = {
  upsertKnownMember,
  syncGuildMembers,
  markMemberLeft,
  getConfiguredMediaChannelIds,
  getCleanupChannelIds,
  setCleanupChannelIds,
  collectConfiguredChannels,
  seedMediaChannelsAuthors,
  searchMembersByQuery
};
