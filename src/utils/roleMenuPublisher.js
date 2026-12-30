/**
 * Création d'un salon privé contenant des menus de rôles, pour le pont MCP.
 * Le salon est toujours masqué à @everyone : seuls les administrateurs le voient tant qu'aucun rôle n'y est autorisé.
 */
const fetch = require('node-fetch');
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { checkRequiredRoles } = require('./roleRules');

const SNOWFLAKE = /^\d{17,20}$/;
const TYPES = ['select', 'multi_select'];
const MODES = ['normal', 'add', 'remove', 'unique', 'verify', 'unique_verify'];

const text = (value, label, max, optional = false) => {
  if (optional && (value === undefined || value === null || value === '')) return '';
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${label} invalide (${max} caractères maximum).`);
  return value.trim();
};
const list = (value, label, max) => {
  if (!Array.isArray(value) || value.length === 0 || value.length > max) throw new Error(`${label} : entre 1 et ${max} éléments attendus.`);
  return value;
};

/** Un menu ne doit jamais distribuer un rôle géré, trop élevé ou porteur de permissions. */
function assertOfferable(guild, role) {
  if (!role) throw new Error('Un rôle proposé est introuvable.');
  if (role.id === guild.id || role.managed) throw new Error(`Le rôle « ${role.name} » ne peut pas être proposé dans un menu.`);
  if (role.position >= guild.members.me.roles.highest.position) throw new Error(`Le rôle « ${role.name} » est au-dessus du rôle du bot : remontez le rôle du bot.`);
  const harmless = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages | PermissionFlagsBits.ReadMessageHistory;
  if ((BigInt(role.permissions.bitfield) & ~harmless) !== 0n) throw new Error(`Le rôle « ${role.name} » donne des permissions : il ne peut pas être proposé dans un menu.`);
}

/** Vérifie et normalise un message de menus. Les rôles à créer sont ajoutés à newRoles. */
function validateMenuMessage(guild, m, newRoles) {
  const required = m.required_role_id ? String(m.required_role_id) : null;
  if (required && (!SNOWFLAKE.test(required) || !guild.roles.cache.has(required))) throw new Error('Rôle prérequis introuvable.');
  if (m.color !== undefined && !/^#[0-9a-f]{6}$/i.test(m.color)) throw new Error('Couleur invalide (format #RRGGBB).');
  const selectors = list(m.selectors, 'Menus par message', 5).map(s => {
    if (!TYPES.includes(s.type) || !MODES.includes(s.mode)) throw new Error('Type ou mode de menu invalide.');
    if (s.type === 'multi_select' && s.mode.startsWith('unique')) throw new Error('Un menu à plusieurs choix ne peut pas être en mode Unique.');
    const selectorRequired = s.required_role_id ? String(s.required_role_id) : null;
    if (selectorRequired && !guild.roles.cache.has(selectorRequired)) throw new Error('Rôle prérequis d\'un menu introuvable.');
    const allowClear = Boolean(s.allow_clear);
    if (allowClear && s.mode !== 'unique') throw new Error('« Aucun » n\'est possible qu\'en mode Unique.');
    const options = list(s.options, 'Options par menu', allowClear ? 24 : 25).map(o => {
      const option = { label: text(o.label, 'Libellé', 100), emoji: text(o.emoji, 'Emoji', 64, true), style: 'PRIMARY' };
      if (o.new_role) {
        const roleName = text(o.new_role, 'Nom du nouveau rôle', 100);
        const existing = guild.roles.cache.find(r => r.name === roleName);
        if (existing) {
          assertOfferable(guild, existing);
          option.role_id = existing.id;
        } else {
          option.new_role = roleName;
          if (!newRoles.includes(roleName)) newRoles.push(roleName);
        }
      } else {
        if (!SNOWFLAKE.test(String(o.role_id || ''))) throw new Error(`Rôle invalide pour « ${option.label} ».`);
        assertOfferable(guild, guild.roles.cache.get(String(o.role_id)));
        option.role_id = String(o.role_id);
      }
      return option;
    });
    return { placeholder: text(s.placeholder, 'Texte du menu', 100), type: s.type, mode: s.mode, allow_clear: allowClear, required_role_id: selectorRequired, options };
  });
  const error = checkRequiredRoles({ required_role_id: required, selectors });
  if (error) throw new Error(error);
  return { title: text(m.title, 'Titre', 256), description: text(m.description, 'Description', 2000, true), color: m.color || '#5865F2', required_role_id: required, selectors };
}

/** Vérifie et normalise la demande. newRoles liste les rôles à créer (sans permission) ; un rôle du même nom est réutilisé. */
function validateRoleMenuChannel(guild, p) {
  const me = guild.members.me;
  for (const [permission, label] of [[PermissionFlagsBits.ManageChannels, 'Gérer les salons'], [PermissionFlagsBits.ManageRoles, 'Gérer les rôles']]) {
    if (!me?.permissions.has(permission)) throw new Error('Permission manquante pour le bot : ' + label);
  }
  const name = text(p.name, 'Nom du salon', 90);
  if (guild.channels.cache.some(c => c.name === name)) throw new Error(`Un salon nommé « ${name} » existe déjà.`);
  if (p.nsfw !== undefined && typeof p.nsfw !== 'boolean') throw new Error('nsfw invalide.');
  if (p.parentId && guild.channels.cache.get(p.parentId)?.type !== ChannelType.GuildCategory) throw new Error('Catégorie parente introuvable.');

  const newRoles = [];
  const messages = list(p.messages, 'Messages', 5).map(m => validateMenuMessage(guild, m, newRoles));
  if (guild.roles.cache.size + newRoles.length > 250) throw new Error('Limite de 250 rôles atteinte.');
  return { name, parentId: p.parentId || null, nsfw: Boolean(p.nsfw), newRoles, messages };
}

/** Vérifie la modification d'un message de menus déjà publié par le bot. Aucun rôle n'est créé. */
async function validateRoleMenuUpdate(guild, p) {
  if (!guild.members.me?.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('Permission manquante pour le bot : Gérer les rôles');
  const { getAutoroleEmbeds } = require('../database/db');
  const record = getAutoroleEmbeds(guild.id).find(e => e.message_id === String(p.messageId));
  if (!record || record.type === 'simple') throw new Error('Ce message n\'est pas un menu de rôles enregistré par le bot.');
  const channel = guild.channels.cache.get(record.channel_id);
  const message = await channel?.messages?.fetch(record.message_id).catch(() => null);
  if (!message || message.author.id !== guild.members.me.id) throw new Error('Message introuvable, ou non publié par le bot.');
  const newRoles = [];
  const menu = validateMenuMessage(guild, p, newRoles);
  if (newRoles.length) throw new Error(`Rôle(s) inexistant(s) : ${newRoles.join(', ')}. Une modification ne crée pas de rôle.`);
  return { ...menu, record, channel };
}

function summarizeRoleMenuUpdate(guild, u) {
  const roleName = id => guild.roles.cache.get(id)?.name || id;
  const summary = [
    `Serveur : ${guild.name}`,
    `• Modifier le message « ${u.record.title} » dans #${u.channel.name} (aucun rôle créé)`,
    `• Nouveau titre : ${u.title}${u.required_role_id ? ` (prérequis : ${roleName(u.required_role_id)})` : ' (SANS rôle prérequis)'}`,
    ...u.selectors.map(s => `• ${s.placeholder}${s.required_role_id ? ` (prérequis : ${roleName(s.required_role_id)})` : ''} : ${s.options.map(o => o.label).join(', ')}`)
  ].join('\n');
  if (summary.length > 1300) throw new Error('Proposition trop longue pour être relue en message privé : réduisez-la.');
  return summary;
}

async function sendMenuMessage(guild, channelId, m, selectors, existingMessageId = null) {
  const response = await fetch(`http://127.0.0.1:${process.env.BOT_API_PORT || 49605}/bot/send-autorole`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ guildId: guild.id, channelId, title: m.title, description: m.description, color: m.color, type: 'select', mode: 'normal', selectors, options: [], existingMessageId })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.messageId) throw new Error('Publication du menu impossible : ' + (data.error || 'HTTP ' + response.status));
  return data.messageId;
}

function saveMenuMessage(guild, channelId, messageId, m, selectors, record = null) {
  const { db, addAutoroleEmbed, addAutoroleOption } = require('../database/db');
  db.transaction(() => {
    addAutoroleEmbed(guild.id, messageId, channelId, m.title, m.description, m.color, record?.thumbnail || 0, record?.image_url || null, 'select', 'normal', JSON.stringify(selectors), m.required_role_id);
    db.prepare('DELETE FROM autorole_options WHERE message_id = ?').run(messageId);
    selectors.forEach(s => s.options.forEach(o => addAutoroleOption(messageId, o.role_id, o.label, o.emoji, o.style)));
  })();
}

async function updateRoleMenuMessage(guild, payload) {
  const u = await validateRoleMenuUpdate(guild, payload);
  const messageId = await sendMenuMessage(guild, u.channel.id, u, u.selectors, u.record.message_id);
  saveMenuMessage(guild, u.channel.id, messageId, u, u.selectors, u.record);
  return { id: u.channel.id, name: u.channel.name, messageIds: [messageId], createdRoles: [] };
}

/** Résumé lisible pour la demande d'approbation (1300 caractères maximum). */
function summarizeRoleMenuChannel(guild, p) {
  const lines = [
    `Serveur : ${guild.name}`,
    `• Créer le salon « ${p.name} », visible uniquement par les administrateurs${p.nsfw ? ', NSFW' : ''}`,
    p.newRoles.length ? `• Créer ${p.newRoles.length} rôle(s) sans permission : ${p.newRoles.join(', ')}` : '• Aucun nouveau rôle',
    ...p.messages.map(m => `• Publier « ${m.title} »${m.required_role_id ? ` (prérequis : ${guild.roles.cache.get(m.required_role_id)?.name})` : ''} : ${m.selectors.map(s => `${s.placeholder} (${s.options.length}${s.required_role_id ? ', prérequis ' + guild.roles.cache.get(s.required_role_id)?.name : ''})`).join(', ')}`)
  ];
  const summary = lines.join('\n');
  if (summary.length > 1300) throw new Error('Proposition trop longue pour être relue en message privé : réduisez-la.');
  return summary;
}

/** Exécute la demande. En cas d'échec, tout ce qui vient d'être créé est retiré. */
async function publishRoleMenuChannel(guild, payload, reason) {
  // Revérifié ici : les rôles ont pu changer depuis la préparation
  const p = validateRoleMenuChannel(guild, payload);
  const { deleteAutoroleEmbed } = require('../database/db');
  const createdRoles = [];
  const messageIds = [];
  let channel = null;
  try {
    const roleIds = new Map();
    for (const name of p.newRoles) {
      const role = await guild.roles.create({ name, permissions: [], reason });
      createdRoles.push(role);
      roleIds.set(name, role.id);
    }
    channel = await guild.channels.create({
      name: p.name, type: ChannelType.GuildText, parent: p.parentId || undefined, nsfw: p.nsfw,
      permissionOverwrites: [{ id: guild.id, deny: [PermissionFlagsBits.ViewChannel] }], reason
    });
    for (const m of p.messages) {
      const selectors = m.selectors.map(s => ({
        ...s, options: s.options.map(({ new_role, ...o }) => ({ ...o, role_id: o.role_id || roleIds.get(new_role) }))
      }));
      const messageId = await sendMenuMessage(guild, channel.id, m, selectors);
      messageIds.push(messageId);
      saveMenuMessage(guild, channel.id, messageId, m, selectors);
    }
    return { id: channel.id, name: channel.name, messageIds, createdRoles: createdRoles.map(r => ({ id: r.id, name: r.name })) };
  } catch (error) {
    const leftovers = [];
    if (channel) await channel.delete('Annulation : ' + reason).catch(() => leftovers.push('salon ' + p.name));
    for (const role of createdRoles) await role.delete('Annulation : ' + reason).catch(() => leftovers.push('rôle ' + role.name));
    messageIds.forEach(id => { try { deleteAutoroleEmbed(guild.id, id); } catch (_) {} });
    throw new Error(error.message + (leftovers.length ? ' À supprimer à la main : ' + leftovers.join(', ') : ' Tout a été annulé.'));
  }
}

module.exports = { validateRoleMenuChannel, summarizeRoleMenuChannel, publishRoleMenuChannel, validateRoleMenuUpdate, summarizeRoleMenuUpdate, updateRoleMenuMessage };
