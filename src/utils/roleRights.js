/** Droits des rôles (pont MCP) : retire des droits de rôles existants (jamais d'ajout de droit sensible) et règle l'accès à des salons, avec sauvegarde. */
const { PermissionFlagsBits, PermissionsBitField } = require('discord.js');
const { db, getPermissionsConfig, updatePermissionsConfig } = require('../database/db');
const { loadMembers } = require('./gatedAccess');

db.prepare(`CREATE TABLE IF NOT EXISTS role_backups_rights (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, created_at INTEGER NOT NULL, restored_at INTEGER, data_json TEXT NOT NULL)`).run();

const CHANNEL_SAFE = new Set(['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'AddReactions', 'AttachFiles', 'EmbedLinks', 'SendMessagesInThreads', 'CreatePublicThreads', 'CreatePrivateThreads', 'Connect', 'Speak']);
const FR = {
  Administrator: 'Administrateur', ManageGuild: 'Gérer le serveur', ManageRoles: 'Gérer les rôles', ManageChannels: 'Gérer les salons', ManageWebhooks: 'Gérer les webhooks', BanMembers: 'Bannir', KickMembers: 'Expulser',
  ModerateMembers: 'Exclure temporairement', ManageMessages: 'Gérer les messages', ManageNicknames: 'Gérer les pseudos', ManageThreads: 'Gérer les fils', ManageEvents: 'Gérer les événements', CreateEvents: 'Créer des événements', MentionEveryone: 'Mentionner @everyone',
  ManageGuildExpressions: 'Gérer les emojis', CreateGuildExpressions: 'Créer des emojis', MuteMembers: 'Rendre muet', DeafenMembers: 'Mettre en sourdine', MoveMembers: 'Déplacer en vocal', SendTTSMessages: 'Messages vocaux de synthèse', ViewChannel: 'Voir les salons',
  SendMessages: 'Écrire', ReadMessageHistory: 'Lire l\'historique', PrioritySpeaker: 'Voix prioritaire', AttachFiles: 'Joindre des fichiers', EmbedLinks: 'Liens', AddReactions: 'Réagir', SendMessagesInThreads: 'Écrire dans les fils', Connect: 'Se connecter', Speak: 'Parler'
};
const fr = n => FR[n] || n;
const list = (value, label) => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 60) throw new Error(`Liste « ${label} » invalide.`);
  for (const n of value) if (!Object.hasOwn(PermissionFlagsBits, n)) throw new Error('Permission inconnue : ' + n);
  return [...new Set(value)];
};

function validate(guild, p) {
  const me = guild.members.me;
  for (const n of ['ManageRoles', 'ManageChannels']) if (!me?.permissions.has(PermissionFlagsBits[n])) throw new Error('Permission manquante pour le bot : ' + fr(n));
  const getRole = id => {
    const role = guild.roles.cache.get(String(id));
    if (!role || role.id === guild.id) throw new Error('Rôle introuvable : ' + id);
    if (role.managed) throw new Error(`« ${role.name} » appartient à un bot.`);
    if (role.position >= me.roles.highest.position) throw new Error(`« ${role.name} » est au-dessus du rôle du bot.`);
    return role;
  };
  if (p.mentionable !== undefined && (!Array.isArray(p.mentionable) || p.mentionable.length > 5)) throw new Error('Liste « mentionable » invalide.');
  const mentionable = (p.mentionable || []).map(getRole).filter(r => !r.mentionable);
  const botAdmin = p.botAdminRoleId === undefined ? null : getRole(p.botAdminRoleId);
  // Un même réglage peut viser plusieurs salons d'un coup (channelIds)
  const rawRoles = p.roles || [], rawChannels = Array.isArray(p.channels) ? p.channels.flatMap(c => Array.isArray(c?.channelIds) ? c.channelIds.map(channelId => ({ ...c, channelId })) : [c]) : p.channels || [];
  if (!Array.isArray(rawRoles) || !Array.isArray(rawChannels) || rawRoles.length + rawChannels.length + mentionable.length + (botAdmin ? 1 : 0) < 1 || rawRoles.length > 15 || rawChannels.length > 80) throw new Error('Entre 1 et 15 rôles, et 80 salons maximum.');
  const seen = new Set();
  const once = key => { if (seen.has(key)) throw new Error('Élément cité deux fois.'); seen.add(key); };
  const roles = rawRoles.map(r => {
    const role = getRole(r.roleId); once(role.id);
    const remove = list(r.remove, 'remove').filter(n => (role.permissions.bitfield & PermissionFlagsBits[n]) !== 0n);
    if (!remove.length) throw new Error(`« ${role.name} » n'a aucun de ces droits.`);
    return { role, remove, next: remove.reduce((bits, n) => bits & ~PermissionFlagsBits[n], role.permissions.bitfield) };
  });
  const channels = rawChannels.map(c => {
    const channel = guild.channels.cache.get(String(c.channelId));
    if (!channel?.permissionOverwrites) throw new Error('Salon introuvable : ' + c.channelId);
    const role = getRole(c.roleId); once(channel.id + role.id);
    const allow = list(c.allow, 'allow'), deny = list(c.deny, 'deny'), reset = list(c.reset, 'reset');
    for (const n of [...allow, ...deny]) if (!CHANNEL_SAFE.has(n)) throw new Error('Permission non autorisée par le pont IA : ' + n);
    if (allow.some(n => deny.includes(n))) throw new Error('Un droit ne peut pas être autorisé et refusé.');
    const current = channel.permissionOverwrites.cache.get(role.id);
    // Remettre au neutre ne sert qu'à retirer une autorisation, jamais à lever un refus
    for (const n of reset) if (!current?.allow.has(PermissionFlagsBits[n], false)) throw new Error(`${channel.name} : « ${fr(n)} » n'est pas autorisé pour ${role.name}.`);
    if (!allow.length && !deny.length && !reset.length) throw new Error('Aucun changement demandé pour ' + channel.name);
    return { channel, role, allow, deny, reset };
  });
  return { roles, channels, mentionable, botAdmin };
}

const SENSITIVE = ['Administrator', 'BanMembers', 'KickMembers', 'ModerateMembers', 'ManageMessages', 'ManageRoles', 'ManageChannels', 'ViewChannel'];
async function summarizeRoleRights(guild, p) {
  const { roles, channels, mentionable, botAdmin } = validate(guild, p);
  const next = new Map(roles.map(r => [r.role.id, r.next]));
  const lost = new Map();
  if (roles.length) {
    for (const m of (await loadMembers(guild)).values()) {
      if (m.user.bot || m.id === guild.ownerId) continue;
      const mine = [...guild.roles.cache.values()].filter(r => r.id === guild.id || m.roles.cache.has(r.id));
      const before = mine.reduce((b, r) => b | r.permissions.bitfield, 0n), after = mine.reduce((b, r) => b | (next.get(r.id) ?? r.permissions.bitfield), 0n);
      if (after & PermissionFlagsBits.Administrator) continue;
      for (const n of SENSITIVE) if ((before & PermissionFlagsBits[n]) && !(after & PermissionFlagsBits[n])) lost.set(n, [...(lost.get(n) || []), m.displayName || m.id]);
    }
  }
  const lines = [`Serveur : ${guild.name}`];
  for (const r of roles) lines.push(`• ${r.role.name} perd : ${r.remove.map(fr).join(', ')}`);
  // Les salons qui reçoivent le même réglage sont regroupés pour que tout tienne dans le message d'approbation
  const grouped = new Map();
  for (const c of channels) {
    const what = [c.allow.length && 'autorise ' + c.allow.map(fr).join(', '), c.deny.length && 'refuse ' + c.deny.map(fr).join(', '), c.reset.length && 'retire ' + c.reset.map(fr).join(', ')].filter(Boolean).join(' ; ');
    const key = `• ${c.role.name}, ${what}`;
    grouped.set(key, [...(grouped.get(key) || []), '#' + c.channel.name]);
  }
  for (const [key, names] of grouped) lines.push(`${key} : ${names.join(', ')}`);
  for (const r of mentionable) lines.push(`• @${r.name} peut être mentionné par tout le monde`);
  if (botAdmin) lines.push(`• Rôle administrateur dans le bot : ${botAdmin.name} (commandes d'administration, et accès à une suite privée ou à un ticket quand on le mentionne dedans)`);
  if (lost.size) lines.push('Personnes concernées :', ...[...lost].map(([n, who]) => `– ${fr(n)} : ${who.slice(0, 8).join(', ')}${who.length > 8 ? ` et ${who.length - 8} autre(s)` : ''}`));
  lines.push('Sauvegarde automatique avant le changement.');
  const text = lines.join('\n');
  if (text.length > 1700) throw new Error('Demande trop longue pour être affichée en entier : fais-la en plusieurs fois.');
  return text;
}

const snapshot = (channel, role) => {
  const o = channel.permissionOverwrites.cache.get(role.id);
  return { channelId: channel.id, roleId: role.id, exists: Boolean(o), allow: String(o?.allow.bitfield ?? 0n), deny: String(o?.deny.bitfield ?? 0n) };
};
const store = (guild, data) => Number(db.prepare('INSERT INTO role_backups_rights (guild_id, created_at, data_json) VALUES (?, ?, ?)').run(guild.id, Date.now(), JSON.stringify(data)).lastInsertRowid);

function setBotAdmin(guildId, roleId) {
  const c = getPermissionsConfig(guildId);
  updatePermissionsConfig(guildId, roleId, c.modo_role_id, c.dashboard_roles || '', c.admin_cmds_roles || '', c.modo_cmds_roles || '');
}

async function applyRoleRights(guild, p, reason) {
  const { roles, channels, mentionable, botAdmin } = validate(guild, p);
  const id = store(guild, { mentionable: mentionable.map(r => r.id), ...(botAdmin ? { botAdmin: getPermissionsConfig(guild.id).admin_role_id || null } : {}), roles: roles.map(r => ({ roleId: r.role.id, permissions: String(r.role.permissions.bitfield) })), channels: channels.map(c => snapshot(c.channel, c.role)) });
  try {
    for (const c of channels) await c.channel.permissionOverwrites.edit(c.role, { ...Object.fromEntries(c.reset.map(n => [n, null])), ...Object.fromEntries(c.allow.map(n => [n, true])), ...Object.fromEntries(c.deny.map(n => [n, false])) }, { reason });
    for (const r of mentionable) await r.edit({ mentionable: true, reason });
    if (botAdmin) setBotAdmin(guild.id, botAdmin.id);
    for (const r of roles) await r.role.edit({ permissions: new PermissionsBitField(r.next), reason });
  } catch (error) { throw new Error(`Changement incomplet : ${error.message} (sauvegarde des droits n° ${id})`); }
  return { id: String(id), name: `${roles.length} rôle(s) et ${channels.length} accès réglés, sauvegarde des droits n° ${id}` };
}

const listRightsBackups = guildId => db.prepare('SELECT id, created_at, restored_at FROM role_backups_rights WHERE guild_id = ? ORDER BY id DESC LIMIT 20').all(guildId);

function readBackup(guild, p) {
  const row = db.prepare('SELECT * FROM role_backups_rights WHERE id = ? AND guild_id = ?').get(Number(p.backupId), guild.id);
  if (!row) throw new Error('Sauvegarde des droits introuvable.');
  if (row.restored_at) throw new Error('Cette sauvegarde a déjà été rétablie.');
  const data = JSON.parse(row.data_json);
  const roles = data.roles.filter(r => guild.roles.cache.has(r.roleId)), channels = data.channels.filter(c => guild.channels.cache.has(c.channelId) && guild.roles.cache.has(c.roleId));
  const mentionable = (data.mentionable || []).filter(id => guild.roles.cache.has(id));
  if (!roles.length && !channels.length && !mentionable.length && data.botAdmin === undefined) throw new Error('Rien à rétablir.');
  return { row, roles, channels, mentionable, botAdmin: data.botAdmin };
}
function summarizeRightsRestore(guild, p) {
  const { roles, channels, mentionable, botAdmin } = readBackup(guild, p);
  const back = r => Object.keys(FR).filter(n => (BigInt(r.permissions) & PermissionFlagsBits[n]) && !(guild.roles.cache.get(r.roleId).permissions.bitfield & PermissionFlagsBits[n]));
  return [`Serveur : ${guild.name}`, '⚠️ Rétablir les anciens droits :', ...roles.map(r => `• ${guild.roles.cache.get(r.roleId).name} retrouve : ${back(r).map(fr).join(', ') || 'ses anciens droits'}`), ...(channels.length ? [`• ${channels.length} accès à des salons`] : []), ...(mentionable.length || botAdmin !== undefined ? ['• réglages du bot et des mentions'] : [])].join('\n').slice(0, 1700);
}
async function restoreRights(guild, p, reason) {
  const { row, roles, channels, mentionable, botAdmin } = readBackup(guild, p);
  for (const id of mentionable) await guild.roles.cache.get(id).edit({ mentionable: false, reason });
  if (botAdmin !== undefined) setBotAdmin(guild.id, botAdmin);
  for (const r of roles) await guild.roles.cache.get(r.roleId).edit({ permissions: new PermissionsBitField(BigInt(r.permissions)), reason });
  const names = Object.keys(PermissionFlagsBits);
  for (const c of channels) {
    const po = guild.channels.cache.get(c.channelId).permissionOverwrites;
    if (!c.exists) { await po.delete(c.roleId, reason); continue; }
    await po.edit(c.roleId, Object.fromEntries(names.map(n => [n, (BigInt(c.allow) & PermissionFlagsBits[n]) ? true : (BigInt(c.deny) & PermissionFlagsBits[n]) ? false : null])), { reason });
  }
  db.prepare('UPDATE role_backups_rights SET restored_at = ? WHERE id = ?').run(Date.now(), row.id);
  return { id: String(row.id), name: `Droits rétablis (sauvegarde n° ${row.id})` };
}

module.exports = { summarizeRoleRights, applyRoleRights, listRightsBackups, summarizeRightsRestore, restoreRights };
