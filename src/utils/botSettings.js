/** Réglages du bot modifiables par le pont MCP : rappel de bump et annonces d'anniversaire. */
const { PermissionFlagsBits, ChannelType } = require('discord.js');
const { getBumpConfig, updateBumpConfig, isModuleEnabled } = require('../database/db');
const birthdays = require('./birthdays');
const { readMenu } = require('./actionPingSetup');
const { validateRoleMenuUpdate, updateRoleMenuMessage } = require('./roleMenuPublisher');
const { validateArrange, arrangeRoles } = require('./roleArranger');

const has = (o, k) => o[k] !== undefined;

function textChannel(guild, id) {
  const c = guild.channels.cache.get(String(id));
  if (!c || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(c.type)) throw new Error('Salon texte introuvable : ' + id);
  const perms = c.permissionsFor(guild.members.me);
  for (const [n, label] of [['ViewChannel', 'voir'], ['SendMessages', 'écrire'], ['EmbedLinks', 'intégrer des liens']]) if (!perms?.has(PermissionFlagsBits[n])) throw new Error(`Le bot ne peut pas ${label} dans #${c.name}.`);
  return c;
}

/** Rôle « préviens-moi des anniversaires » : créé au besoin, rangé, puis proposé dans un menu. */
async function validateNotify(guild, n) {
  const name = String(n.roleName || '').trim();
  if (!name || name.length > 100) throw new Error('Nom de rôle invalide.');
  if (guild.roles.cache.some(r => r.name === name)) throw new Error(`Le rôle « ${name} » existe déjà.`);
  const spare = [...guild.roles.cache.values()].find(r => !r.managed && r.id !== guild.id && r.id !== n.afterRoleId && BigInt(r.permissions.bitfield) === 0n && r.position < guild.members.me.roles.highest.position);
  validateArrange(guild, { groups: [{ afterRoleId: n.afterRoleId, roles: [{ roleId: spare?.id }] }] });
  if (!n.menu || typeof n.menu.label !== 'string' || !n.menu.label.trim() || n.menu.label.length > 80 || String(n.menu.description || '').length > 100) throw new Error('Choix de menu invalide.');
  // Le rôle n'existe pas encore : le reste du menu est vérifié sans lui
  const { payload } = readMenu(guild, n.menu, null);
  payload.selectors.forEach(s => { s.options = s.options.filter(o => o.role_id); });
  if (payload.selectors.find(s => s.placeholder === n.menu.placeholder).options.length >= 25) throw new Error('Ce menu a déjà 25 choix.');
  const menu = await validateRoleMenuUpdate(guild, payload);
  return { name, menu, anchor: guild.roles.cache.get(String(n.afterRoleId)) };
}

async function validate(guild, p) {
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
    out.birthdays = { channel, notify: b.notify ? await validateNotify(guild, b.notify) : null, config: { ...current, channel_id: channel.id, hour, title: b.title ?? current.title, message: b.message ?? current.message, ping: b.ping ?? Boolean(current.ping) } };
  }
  return out;
}

async function summarizeBotSettings(guild, p) {
  const u = await validate(guild, p), lines = [`Serveur : ${guild.name}`];
  if (u.bump) lines.push(`• Rappel de bump : envoyé dans #${u.bump.channel.name}, avec le ping de ${u.bump.role.name}, 2 heures après chaque bump`);
  if (u.birthdays) lines.push(`• Anniversaires : annoncés dans #${u.birthdays.channel.name} à ${u.birthdays.config.hour} h${u.birthdays.config.ping ? ', avec le ping de la personne' : ', sans ping'}`, `• Titre : ${u.birthdays.config.title}`, `• Message : ${u.birthdays.config.message}`);
  const n = u.birthdays?.notify;
  if (n) lines.push(`• Créer le rôle « ${n.name} », sans permission, sous « ${n.anchor.name} » : il sera mentionné à chaque anniversaire`, `• Ajouter le choix « ${p.birthdays.notify.menu.label} » au menu « ${p.birthdays.notify.menu.placeholder} » dans #${n.menu.channel.name} et dans /roles`);
  return lines.join('\n').slice(0, 1700);
}

async function applyBotSettings(guild, p, reason) {
  const u = await validate(guild, p), n = u.birthdays?.notify;
  if (n) {
    const role = await guild.roles.create({ name: n.name, permissions: [], mentionable: false, hoist: false, reason });
    try {
      await arrangeRoles(guild, { groups: [{ afterRoleId: p.birthdays.notify.afterRoleId, roles: [{ roleId: role.id }] }] }, reason);
      await updateRoleMenuMessage(guild, readMenu(guild, p.birthdays.notify.menu, role.id).payload);
    } catch (error) {
      const clean = await role.delete('Annulation').then(() => true, () => false);
      throw new Error(error.message + (clean ? ' Rien n\'a été changé.' : ' Le rôle créé est à supprimer à la main.'));
    }
    u.birthdays.config.notify_role_id = role.id;
  }
  if (u.bump) updateBumpConfig(guild.id, u.bump.channel.id, u.bump.role.id);
  if (u.birthdays) birthdays.saveConfig(guild.id, u.birthdays.config);
  return { id: guild.id, name: 'Réglé : ' + [u.bump && 'rappel de bump', u.birthdays && 'anniversaires'].filter(Boolean).join(' et ') };
}

/** Réglages actuels, visibles dans bagbot_get_server. */
function readBotSettings(guild) {
  const bump = getBumpConfig(guild.id), b = birthdays.getConfig(guild.id);
  return {
    logs: require('./logSetup').readLogs(guild.id),
    bump: { channelId: bump.reminder_channel, roleId: bump.reminder_role },
    birthdays: { enabled: isModuleEnabled(guild.id, 'birthdays'), channelId: b.channel_id, roleId: b.role_id, notifyRoleId: b.notify_role_id, hour: b.hour, ping: Boolean(b.ping), title: b.title, message: b.message, saved: birthdays.getBirthdays(guild.id).length }
  };
}

module.exports = { summarizeBotSettings, applyBotSettings, readBotSettings };
