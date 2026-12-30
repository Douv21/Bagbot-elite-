/**
 * Accès direct : un salon ne s'ouvre qu'aux membres qui ont un rôle choisi (ex. « femme ») ET un rôle validé (ex. « membres »),
 * sans rôle d'accès en plus. Discord ne sachant pas exiger deux rôles, le bot ouvre le salon à chaque personne concernée.
 * À l'inverse, un rôle « non » (ex. « no-nude ») peut cacher des salons : un refus sur un rôle ne suffit pas, car l'autorisation d'un autre rôle gagne.
 */
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { db } = require('../database/db');

db.exec(`CREATE TABLE IF NOT EXISTS direct_access (
  guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, source_role_id TEXT NOT NULL, required_role_id TEXT NOT NULL, PRIMARY KEY (channel_id, source_role_id));
CREATE TABLE IF NOT EXISTS user_direct_access (guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (channel_id, user_id));
CREATE TABLE IF NOT EXISTS direct_hide (guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, role_id TEXT NOT NULL, PRIMARY KEY (channel_id, role_id));
CREATE TABLE IF NOT EXISTS user_direct_hide (guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (channel_id, user_id))`);

const getRules = guildId => db.prepare('SELECT * FROM direct_access WHERE guild_id = ?').all(guildId);
const isTracked = (channelId, userId) => Boolean(db.prepare('SELECT 1 FROM user_direct_access WHERE channel_id = ? AND user_id = ?').get(channelId, userId));
const forget = (channelId, userId) => db.prepare('DELETE FROM user_direct_access WHERE channel_id = ? AND user_id = ?').run(channelId, userId);

/** Ouvre ou referme les salons pour un membre. Seuls les accès ouverts par le bot sont retirés, jamais ceux donnés à la main. */
async function syncDirectMember(member, rules = getRules(member.guild.id)) {
  let changed = 0;
  if (member.user?.bot) return changed;
  for (const channelId of new Set(rules.map(r => r.channel_id))) {
    const channel = member.guild.channels.cache.get(channelId);
    if (!channel) continue;
    const allowed = rules.some(r => r.channel_id === channelId && member.roles.cache.has(r.source_role_id) && member.roles.cache.has(r.required_role_id));
    const current = channel.permissionOverwrites.cache.get(member.id);
    if (allowed && !current?.allow.has(PermissionFlagsBits.ViewChannel)) {
      // Une personne à qui le staff a fermé ce salon à la main reste dehors
      if (current?.deny.has(PermissionFlagsBits.ViewChannel)) continue;
      await channel.permissionOverwrites.edit(member, { ViewChannel: true }, { reason: 'Accès direct : conditions remplies' });
      db.prepare('INSERT OR IGNORE INTO user_direct_access VALUES (?, ?, ?)').run(member.guild.id, channelId, member.id);
      changed++;
    } else if (!allowed && isTracked(channelId, member.id)) {
      if (current) await channel.permissionOverwrites.delete(member.id, 'Accès direct : condition non remplie');
      forget(channelId, member.id);
      changed++;
    }
  }
  return changed;
}

const getHides = guildId => db.prepare('SELECT * FROM direct_hide WHERE guild_id = ?').all(guildId);

/** Cache ou réaffiche les salons d'après les rôles « non ». Le staff qui modère continue de tout voir. */
async function syncHiddenMember(member, hides = getHides(member.guild.id)) {
  let changed = 0;
  if (member.user?.bot) return changed;
  const moderates = Boolean(member.permissions?.has(PermissionFlagsBits.ManageMessages));
  for (const channelId of new Set(hides.map(h => h.channel_id))) {
    const channel = member.guild.channels.cache.get(channelId);
    if (!channel) continue;
    const hide = !moderates && hides.some(h => h.channel_id === channelId && member.roles.cache.has(h.role_id));
    const tracked = Boolean(db.prepare('SELECT 1 FROM user_direct_hide WHERE channel_id = ? AND user_id = ?').get(channelId, member.id));
    const current = channel.permissionOverwrites.cache.get(member.id);
    if (hide && !current?.deny.has(PermissionFlagsBits.ViewChannel)) {
      await channel.permissionOverwrites.edit(member, { ViewChannel: false }, { reason: 'Salon caché : choix du membre' });
      db.prepare('INSERT OR IGNORE INTO user_direct_hide VALUES (?, ?, ?)').run(member.guild.id, channelId, member.id);
      changed++;
    } else if (!hide && tracked) {
      if (current) await channel.permissionOverwrites.delete(member.id, 'Salon réaffiché : choix du membre');
      db.prepare('DELETE FROM user_direct_hide WHERE channel_id = ? AND user_id = ?').run(channelId, member.id);
      changed++;
    }
  }
  return changed;
}

async function syncDirectGuild(guild) {
  const rules = getRules(guild.id), hides = getHides(guild.id);
  if (!rules.length && !hides.length) return 0;
  const members = await require('./gatedAccess').loadMembers(guild);
  let changed = 0;
  for (const member of members.values()) changed += await syncDirectMember(member, rules) + await syncHiddenMember(member, hides);
  // Personnes parties pendant l'arrêt du bot
  for (const row of db.prepare('SELECT user_id FROM user_direct_access WHERE guild_id = ? UNION SELECT user_id FROM user_direct_hide WHERE guild_id = ?').all(guild.id, guild.id)) if (!members.has(row.user_id)) await removeDirectAccess(guild, row.user_id);
  return changed;
}

/** Au départ d'un membre, son accès personnel est retiré : il ne le retrouvera pas en revenant sans être validé. */
async function removeDirectAccess(guild, userId) {
  for (const { channel_id: channelId } of db.prepare('SELECT channel_id FROM user_direct_access WHERE guild_id = ? AND user_id = ?').all(guild.id, userId)) {
    await guild.channels.cache.get(channelId)?.permissionOverwrites.delete(userId, 'Accès direct : départ du membre').catch(() => null);
    forget(channelId, userId);
  }
  for (const { channel_id: channelId } of db.prepare('SELECT channel_id FROM user_direct_hide WHERE guild_id = ? AND user_id = ?').all(guild.id, userId)) {
    await guild.channels.cache.get(channelId)?.permissionOverwrites.delete(userId, 'Salon caché : départ du membre').catch(() => null);
    db.prepare('DELETE FROM user_direct_hide WHERE channel_id = ? AND user_id = ?').run(channelId, userId);
  }
}

function validateHide(guild, hide, direct) {
  if (hide === undefined) return null;
  const role = guild.roles.cache.get(String(hide.roleId));
  if (!role || role.id === guild.id) throw new Error('Rôle « non » introuvable.');
  const ids = [...new Set(Array.isArray(hide.channelIds) ? hide.channelIds.map(String) : [])];
  if (!ids.length || ids.length > 10) throw new Error('Entre 1 et 10 salons à cacher attendus.');
  const channels = ids.map(id => {
    const c = guild.channels.cache.get(id);
    if (!c?.permissionOverwrites) throw new Error('Salon introuvable : ' + id);
    if (direct.some(u => u.channel.id === id) || getRules(guild.id).some(r => r.channel_id === id)) throw new Error(`#${c.name} est déjà réglé par deux rôles.`);
    return c;
  });
  return { role, channels };
}

function validate(guild, p) {
  const me = guild.members.me;
  for (const n of ['ManageChannels', 'ManageRoles']) if (!me?.permissions.has(PermissionFlagsBits[n])) throw new Error('Permission manquante pour le bot : ' + n);
  const items = p.items ?? [];
  if (!Array.isArray(items) || (!items.length && p.hide === undefined) || items.length > 5) throw new Error('Entre 1 et 5 salons attendus.');
  const role = id => {
    const r = guild.roles.cache.get(String(id));
    if (!r || r.id === guild.id) throw new Error('Rôle introuvable : ' + id);
    return r;
  };
  const seen = new Set();
  return items.map(item => {
    const channel = guild.channels.cache.get(String(item.channelId));
    if (!channel || ![ChannelType.GuildText, ChannelType.GuildForum].includes(channel.type) || seen.has(channel.id)) throw new Error('Salon introuvable ou cité deux fois : ' + item.channelId);
    seen.add(channel.id);
    const sources = [...new Set(Array.isArray(item.sourceRoleIds) ? item.sourceRoleIds : [])].map(role), required = role(item.requiredRoleId);
    if (!sources.length || sources.length > 5 || sources.includes(required)) throw new Error('Rôles choisis invalides.');
    const old = item.replaceAccessRoleId ? role(item.replaceAccessRoleId) : null;
    if (old) {
      const used = db.prepare('SELECT * FROM gated_access WHERE guild_id = ? AND access_role_id = ?').all(guild.id, old.id);
      if (!used.length) throw new Error(`« ${old.name} » n'est pas un rôle d'accès géré par le bot.`);
      const elsewhere = [...guild.channels.cache.values()].filter(c => c.id !== channel.id && c.permissionOverwrites?.cache.get(old.id)?.allow.has(PermissionFlagsBits.ViewChannel));
      if (elsewhere.length) throw new Error(`« ${old.name} » ouvre aussi #${elsewhere[0].name}.`);
      if (old.managed || old.position >= me.roles.highest.position) throw new Error(`« ${old.name} » ne peut pas être supprimé par le bot.`);
    }
    return { channel, sources, required, old };
  });
}
const qualifies = (m, u) => !m.user.bot && u.sources.some(r => m.roles.cache.has(r.id)) && m.roles.cache.has(u.required.id);

async function summarizeDirectAccess(guild, p) {
  const list = validate(guild, p);
  const members = [...(await require('./gatedAccess').loadMembers(guild)).values()];
  const lines = [`Serveur : ${guild.name}`];
  for (const u of list) {
    lines.push(`• #${u.channel.name} : visible seulement avec ${u.sources.map(r => r.name).join(' ou ')} ET ${u.required.name} (${members.filter(m => qualifies(m, u)).length} personne(s) aujourd'hui), plus le staff`);
    if (u.old) lines.push(`• Supprimer le rôle ${u.old.name}, devenu inutile (avec sauvegarde)`);
  }
  const hide = validateHide(guild, p.hide, list);
  if (hide) lines.push(`• Avec le rôle ${hide.role.name}, on ne voit plus : ${hide.channels.map(c => '#' + c.name).join(', ')} (${members.filter(m => !m.user.bot && m.roles.cache.has(hide.role.id)).length} personne(s) aujourd'hui, sauf le staff qui modère)`);
  lines.push('• Le bot ouvre et referme les salons tout seul quand les rôles changent', '• Aucun message supprimé');
  return lines.join('\n').slice(0, 1700);
}

async function setupDirectAccess(guild, p, reason) {
  const list = validate(guild, p), hide = validateHide(guild, p.hide, list);
  const insert = db.prepare('INSERT OR REPLACE INTO direct_access VALUES (?, ?, ?, ?)');
  db.transaction(() => {
    for (const u of list) {
      db.prepare('DELETE FROM direct_access WHERE channel_id = ?').run(u.channel.id);
      for (const s of u.sources) insert.run(guild.id, u.channel.id, s.id, u.required.id);
    }
    if (hide) for (const c of hide.channels) db.prepare('INSERT OR IGNORE INTO direct_hide VALUES (?, ?, ?)').run(guild.id, c.id, hide.role.id);
  })();
  // Tout le monde reçoit son accès avant que l'ancien ne soit fermé
  await syncDirectGuild(guild);
  for (const u of list) {
    for (const r of [u.required, ...u.sources]) {
      if (u.channel.permissionOverwrites.cache.get(r.id)?.allow.has(PermissionFlagsBits.ViewChannel)) await u.channel.permissionOverwrites.edit(r, { ViewChannel: null }, { reason });
    }
    if (!u.old) continue;
    db.prepare('DELETE FROM gated_access WHERE guild_id = ? AND access_role_id = ?').run(guild.id, u.old.id);
    await require('./roleCleanup').deleteRoles(guild, { roleIds: [u.old.id] }, reason);
  }
  return { id: guild.id, name: `Accès réglé pour ${[...list.map(u => u.channel), ...(hide?.channels || [])].map(c => c.name).join(', ')}` };
}

module.exports = { syncDirectMember, syncHiddenMember, syncDirectGuild, removeDirectAccess, summarizeDirectAccess, setupDirectAccess };
