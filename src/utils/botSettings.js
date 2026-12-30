/** Réglages du bot modifiables par le pont MCP : rappel de bump et annonces d'anniversaire. */
const { PermissionFlagsBits, ChannelType } = require('discord.js');
const { getBumpConfig, updateBumpConfig, isModuleEnabled } = require('../database/db');
const birthdays = require('./birthdays');

const has = (o, k) => o[k] !== undefined;

function textChannel(guild, id) {
  const c = guild.channels.cache.get(String(id));
  if (!c || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(c.type)) throw new Error('Salon texte introuvable : ' + id);
  const perms = c.permissionsFor(guild.members.me);
  for (const [n, label] of [['ViewChannel', 'voir'], ['SendMessages', 'écrire'], ['EmbedLinks', 'intégrer des liens']]) if (!perms?.has(PermissionFlagsBits[n])) throw new Error(`Le bot ne peut pas ${label} dans #${c.name}.`);
  return c;
}

function validate(guild, p) {
  if (!p.bump && !p.birthdays) throw new Error('Aucun réglage demandé.');
  const out = {};
  if (p.bump) {
    const channel = textChannel(guild, p.bump.channelId), role = guild.roles.cache.get(String(p.bump.roleId));
    if (!role || role.id === guild.id || role.managed) throw new Error('Rôle à mentionner introuvable.');
    if (!role.mentionable && !channel.permissionsFor(guild.members.me).has(PermissionFlagsBits.MentionEveryone)) throw new Error(`Le bot ne peut pas mentionner ${role.name}.`);
    out.bump = { channel, role };
  }
  if (p.birthdays) {
    const b = p.birthdays, current = birthdays.getConfig(guild.id);
    const channel = textChannel(guild, b.channelId);
    const hour = has(b, 'hour') ? b.hour : current.hour;
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new Error('Heure invalide.');
    for (const [k, max] of [['title', 200], ['message', 1500]]) if (has(b, k) && (typeof b[k] !== 'string' || !b[k].trim() || b[k].length > max)) throw new Error(`Texte « ${k} » invalide.`);
    if (has(b, 'ping') && typeof b.ping !== 'boolean') throw new Error('ping invalide.');
    out.birthdays = { channel, config: { ...current, channel_id: channel.id, hour, title: b.title ?? current.title, message: b.message ?? current.message, ping: b.ping ?? Boolean(current.ping) } };
  }
  return out;
}

function summarizeBotSettings(guild, p) {
  const u = validate(guild, p), lines = [`Serveur : ${guild.name}`];
  if (u.bump) lines.push(`• Rappel de bump : envoyé dans #${u.bump.channel.name}, avec le ping de ${u.bump.role.name}, 2 heures après chaque bump`);
  if (u.birthdays) lines.push(`• Anniversaires : annoncés dans #${u.birthdays.channel.name} à ${u.birthdays.config.hour} h${u.birthdays.config.ping ? ', avec le ping de la personne' : ', sans ping'}`, `• Titre : ${u.birthdays.config.title}`, `• Message : ${u.birthdays.config.message}`);
  return lines.join('\n').slice(0, 1700);
}

function applyBotSettings(guild, p) {
  const u = validate(guild, p);
  if (u.bump) updateBumpConfig(guild.id, u.bump.channel.id, u.bump.role.id);
  if (u.birthdays) birthdays.saveConfig(guild.id, u.birthdays.config);
  return { id: guild.id, name: 'Réglé : ' + [u.bump && 'rappel de bump', u.birthdays && 'anniversaires'].filter(Boolean).join(' et ') };
}

/** Réglages actuels, visibles dans bagbot_get_server. */
function readBotSettings(guild) {
  const bump = getBumpConfig(guild.id), b = birthdays.getConfig(guild.id);
  return {
    bump: { channelId: bump.reminder_channel, roleId: bump.reminder_role },
    birthdays: { enabled: isModuleEnabled(guild.id, 'birthdays'), channelId: b.channel_id, roleId: b.role_id, hour: b.hour, ping: Boolean(b.ping), title: b.title, message: b.message, saved: birthdays.getBirthdays(guild.id).length }
  };
}

module.exports = { summarizeBotSettings, applyBotSettings, readBotSettings };
