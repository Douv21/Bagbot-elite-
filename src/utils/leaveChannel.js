/** Salon des départs (pont MCP) : message envoyé quand un membre part, seulement s'il avait un rôle donné. */
const { PermissionFlagsBits, ChannelType } = require('discord.js');
const { db } = require('../database/db');

const TEXTS = { title: 100, description: 1000, footer: 200 };

function validateLeaveChannel(guild, p) {
  const me = guild.members.me;
  for (const n of ['ManageChannels', 'ManageRoles']) if (!me?.permissions.has(PermissionFlagsBits[n])) throw new Error('Permission manquante pour le bot : ' + n);
  const text = id => {
    const c = guild.channels.cache.get(String(id));
    if (!c || c.type !== ChannelType.GuildText) throw new Error('Salon texte introuvable : ' + id);
    return c;
  };
  const model = text(p.likeChannelId);
  const channel = p.channelId ? text(p.channelId) : null;
  if (channel?.id === model.id) throw new Error('Le salon des départs doit être différent du salon modèle.');
  const role = guild.roles.cache.get(String(p.roleId));
  if (!role || role.id === guild.id) throw new Error('Rôle introuvable.');
  if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 90) throw new Error('Nom de salon invalide.');
  for (const [key, max] of Object.entries(TEXTS)) if (p[key] !== undefined && (typeof p[key] !== 'string' || p[key].length > max)) throw new Error(`Texte « ${key} » invalide.`);
  if (!p.title || !p.description) throw new Error('Titre et description attendus.');
  if (p.color !== undefined && !/^#[0-9a-f]{6}$/i.test(p.color)) throw new Error('Couleur invalide.');
  return { model, channel, role };
}

function summarizeLeaveChannel(guild, p) {
  const { model, channel, role } = validateLeaveChannel(guild, p);
  return [
    `Serveur : ${guild.name}`,
    channel ? `• #${channel.name} devient #${p.name} (historique conservé)` : `• Créer #${p.name}`,
    `• Placé dans ${model.parent?.name || 'aucune catégorie'}, sous #${model.name}, avec les mêmes accès que #${model.name}`,
    `• Un message y est envoyé quand une personne qui a le rôle ${role.name} quitte le serveur`,
    `• Titre : ${p.title}`, `• Texte : ${p.description}`, ...(p.footer ? [`• Bas du message : ${p.footer}`] : [])
  ].join('\n').slice(0, 1700);
}

async function setupLeaveChannel(guild, p, reason) {
  const { model, channel, role } = validateLeaveChannel(guild, p);
  const permissionOverwrites = [...model.permissionOverwrites.cache.values()].map(o => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny }));
  // La limite « écrire » du modèle ne doit pas empêcher le bot d'envoyer les messages
  if (!permissionOverwrites.some(o => o.id === guild.members.me.id)) {
    permissionOverwrites.push({ id: guild.members.me.id, type: 1, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks], deny: [] });
  }
  const target = channel
    ? await channel.edit({ name: p.name, parent: model.parentId, permissionOverwrites, reason })
    : await guild.channels.create({ name: p.name, type: ChannelType.GuildText, parent: model.parentId, permissionOverwrites, reason });
  await target.setPosition(model.position + 1, { reason }).catch(() => null);
  db.prepare('INSERT OR IGNORE INTO welcome_leave (guild_id) VALUES (?)').run(guild.id);
  db.prepare('UPDATE welcome_leave SET leave_channel = ?, leave_role_filter = ?, leave_title = ?, leave_desc = ?, leave_footer = ?, leave_color = ?, leave_thumbnail = 1 WHERE guild_id = ?')
    .run(target.id, role.id, p.title, p.description, p.footer || null, p.color || '#95A5A6', guild.id);
  return { id: target.id, name: `Salon des départs réglé : ${target.name}` };
}

/** Le départ est-il annoncé ? Sans rôle réglé, tous les départs le sont. */
const announcesLeave = (config, member) => !config.leave_role_filter || Boolean(member.roles?.cache?.has(config.leave_role_filter));

module.exports = { validateLeaveChannel, summarizeLeaveChannel, setupLeaveChannel, announcesLeave };
