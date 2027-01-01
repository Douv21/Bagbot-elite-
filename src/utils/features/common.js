/** Outils communs aux fonctions d'animation. */
const { PermissionFlagsBits } = require('discord.js');

const DAY = 86400000;
const UNITS = { m: 60000, h: 3600000, j: DAY, d: DAY };

/** « 30m », « 2h », « 1j12h » → millisecondes. */
function parseDuration(text, { min = 60000, max = 60 * DAY } = {}) {
  const value = String(text || '').toLowerCase().replace(/\s+/g, '').replace(/minutes?|mins?/g, 'm').replace(/heures?/g, 'h').replace(/jours?/g, 'j');
  if (!/^(\d{1,4}[mhjd])+$/.test(value)) throw new Error('Durée non comprise. Exemples : 30m, 2h, 3j, 1j12h.');
  const total = [...value.matchAll(/(\d+)([mhjd])/g)].reduce((sum, [, n, unit]) => sum + Number(n) * UNITS[unit], 0);
  if (total < min) throw new Error('Durée trop courte : 1 minute minimum.');
  if (total > max) throw new Error(`Durée trop longue : ${Math.round(max / DAY)} jours maximum.`);
  return total;
}

function canManage(member, config) {
  if (!member?.permissions) return false;
  return member.permissions.has(PermissionFlagsBits.ManageGuild) || member.permissions.has(PermissionFlagsBits.ModerateMembers) || (config.manager_roles || []).some(id => member.roles.cache.has(id));
}

/** Salon textuel où le bot peut publier. */
function sendableChannel(guild, id) {
  const channel = guild.channels.cache.get(String(id || ''));
  if (!channel?.isTextBased?.() || channel.isThread?.()) throw new Error('Salon introuvable.');
  const perms = channel.permissionsFor(guild.members.me);
  for (const [name, label] of [['ViewChannel', 'voir'], ['SendMessages', 'écrire dans'], ['EmbedLinks', 'intégrer des liens dans']]) if (!perms?.has(PermissionFlagsBits[name])) throw new Error(`Le bot ne peut pas ${label} #${channel.name}.`);
  return channel;
}

/** Mention d'un rôle encore existant, jamais @everyone. */
function rolePing(guild, roleId) {
  const role = roleId && roleId !== guild.id ? guild.roles.cache.get(roleId) : null;
  return role ? { content: `<@&${role.id}>`, allowedMentions: { roles: [role.id] } } : { allowedMentions: { parse: [] } };
}

const stamp = (ms, style = 'R') => `<t:${Math.floor(ms / 1000)}:${style}>`;
const unknownMessage = error => error?.code === 10008 || error?.code === 10003;

module.exports = { DAY, parseDuration, canManage, sendableChannel, rolePing, stamp, unknownMessage };
