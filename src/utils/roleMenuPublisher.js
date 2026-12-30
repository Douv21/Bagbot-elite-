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

const STYLES = ['PRIMARY', 'SECONDARY', 'SUCCESS', 'DANGER'];

/** Rôle désigné par son nom : réutilisé s'il existe, sinon ajouté à newRoles pour être créé sans permission. */
function resolveNamedRole(guild, value, newRoles) {
  const roleName = text(value, 'Nom du nouveau rôle', 100);
  const existing = guild.roles.cache.find(r => r.name === roleName);
  if (existing) return { id: existing.id };
  if (!newRoles.includes(roleName)) newRoles.push(roleName);
  return { name: roleName };
}

/** Une option donne un ou plusieurs rôles : role_id, role_ids et/ou new_role. */
function validateOption(guild, o, newRoles) {
  const label = text(o.label, 'Libellé', 80);
  const ids = [...(o.role_id ? [o.role_id] : []), ...(Array.isArray(o.role_ids) ? o.role_ids : [])].map(String);
  if (ids.some(id => !SNOWFLAKE.test(id))) throw new Error(`Rôle invalide pour « ${label} ».`);
  const option = { label, emoji: text(o.emoji, 'Emoji', 64, true), style: STYLES.includes(o.style) ? o.style : 'PRIMARY' };
  // Affichée sous le choix dans un menu ; Discord ne l'accepte pas sur un bouton
  const description = text(o.description, `Description de « ${label} »`, 100, true);
  if (description) option.description = description;
  if (o.new_role) {
    const named = resolveNamedRole(guild, o.new_role, newRoles);
    if (named.id) ids.push(named.id); else option.new_role = named.name;
  }
  const unique = [...new Set(ids)];
  if (unique.length + (option.new_role ? 1 : 0) === 0) throw new Error(`Aucun rôle pour « ${label} ».`);
  // L'identifiant d'un bouton ou d'un choix Discord ne peut contenir que 4 rôles
  if (unique.length + (option.new_role ? 1 : 0) > 4) throw new Error(`4 rôles maximum pour « ${label} ».`);
  unique.forEach(id => assertOfferable(guild, guild.roles.cache.get(id)));
  option.role_id = unique.join(',');
  return option;
}

/** Vérifie et normalise un message de menus ou de boutons. Les rôles à créer sont ajoutés à newRoles. */
function validateMenuMessage(guild, m, newRoles) {
  let required = m.required_role_id ? String(m.required_role_id) : null;
  let requiredName = null;
  if (required && (!SNOWFLAKE.test(required) || !guild.roles.cache.has(required))) throw new Error('Rôle prérequis introuvable.');
  if (!required && m.required_role_name) {
    const named = resolveNamedRole(guild, m.required_role_name, newRoles);
    if (named.id) required = named.id; else requiredName = named.name;
  }
  if (m.color !== undefined && !/^#[0-9a-f]{6}$/i.test(m.color)) throw new Error('Couleur invalide (format #RRGGBB).');
  const type = m.type === 'buttons' ? 'buttons' : 'select';
  const options = type === 'buttons' ? list(m.options, 'Boutons', 25).map(o => validateOption(guild, o, newRoles)) : [];
  const selectors = type === 'buttons' ? [] : list(m.selectors, 'Menus par message', 5).map(s => {
    if (!TYPES.includes(s.type) || !MODES.includes(s.mode)) throw new Error('Type ou mode de menu invalide.');
    if (s.type === 'multi_select' && s.mode.startsWith('unique')) throw new Error('Un menu à plusieurs choix ne peut pas être en mode Unique.');
    const selectorRequired = s.required_role_id ? String(s.required_role_id) : null;
    if (selectorRequired && !guild.roles.cache.has(selectorRequired)) throw new Error('Rôle prérequis d\'un menu introuvable.');
    const allowClear = Boolean(s.allow_clear);
    if (allowClear && s.mode !== 'unique') throw new Error('« Aucun » n\'est possible qu\'en mode Unique.');
    return {
      placeholder: text(s.placeholder, 'Texte du menu', 100), type: s.type, mode: s.mode, allow_clear: allowClear, required_role_id: selectorRequired,
      options: list(s.options, 'Options par menu', allowClear ? 24 : 25).map(o => validateOption(guild, o, newRoles))
    };
  });
  const error = checkRequiredRoles({ required_role_id: required, options, selectors });
  if (error) throw new Error(error);
  if (requiredName && [...options, ...selectors.flatMap(s => s.options)].some(o => o.new_role === requiredName)) throw new Error('Un rôle proposé dans un menu ne peut pas être aussi son prérequis.');
  return {
    title: text(m.title, 'Titre', 256), description: text(m.description, 'Description', 4000, true), color: m.color || '#5865F2',
    required_role_id: required, required_role_name: requiredName, type, options, selectors,
    roles_command: m.roles_command === undefined ? undefined : m.roles_command === true && type === 'select'
  };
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
    ...u.options.map(o => `• Bouton ${o.label} → ${o.role_id.split(',').map(roleName).join(' + ')}`),
    ...u.selectors.map(s => `• ${s.placeholder}${s.required_role_id ? ` (prérequis : ${roleName(s.required_role_id)})` : ''} : ${s.options.map(o => o.label).join(', ')}`),
    ...(u.selectors.some(x => x.options.some(o => o.description)) ? [`• ${u.selectors.reduce((n, x) => n + x.options.filter(o => o.description).length, 0)} description(s) affichée(s) sous les choix`] : [])
  ].join('\n');
  if (summary.length > 1300) throw new Error('Proposition trop longue pour être relue en message privé : réduisez-la.');
  return summary;
}

async function sendMenuMessage(guild, channelId, m, existingMessageId = null) {
  const response = await fetch(`http://127.0.0.1:${process.env.BOT_API_PORT || 49605}/bot/send-autorole`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ guildId: guild.id, channelId, title: m.title, description: m.description, color: m.color, type: m.type, mode: 'normal', selectors: m.selectors, options: m.options, existingMessageId })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.messageId) throw new Error('Publication du menu impossible : ' + (data.error || 'HTTP ' + response.status));
  return data.messageId;
}

function saveMenuMessage(guild, channelId, messageId, m, record = null) {
  const { db, addAutoroleEmbed, addAutoroleOption, setRolesCommandPanel } = require('../database/db');
  db.transaction(() => {
    addAutoroleEmbed(guild.id, messageId, channelId, m.title, m.description, m.color, record?.thumbnail || 0, record?.image_url || null, m.type, 'normal', m.selectors.length ? JSON.stringify(m.selectors) : null, m.required_role_id);
    if (m.roles_command !== undefined) setRolesCommandPanel(messageId, m.roles_command);
    db.prepare('DELETE FROM autorole_options WHERE message_id = ?').run(messageId);
    [...m.options, ...m.selectors.flatMap(s => s.options)].forEach(o => addAutoroleOption(messageId, o.role_id, o.label, o.emoji, o.style));
  })();
}

async function updateRoleMenuMessage(guild, payload) {
  const u = await validateRoleMenuUpdate(guild, payload);
  const messageId = await sendMenuMessage(guild, u.channel.id, u, u.record.message_id);
  saveMenuMessage(guild, u.channel.id, messageId, u, u.record);
  return { id: u.channel.id, name: u.channel.name, messageIds: [messageId], createdRoles: [] };
}

/** Plusieurs messages en une approbation : le résumé montre surtout les rôles ajoutés ou retirés des menus. */
async function validateRoleMenuUpdates(guild, p) {
  const updates = [];
  for (const m of list(p.messages, 'Messages', 8)) updates.push(await validateRoleMenuUpdate(guild, m));
  if (new Set(updates.map(u => u.record.message_id)).size !== updates.length) throw new Error('Un message est cité deux fois.');
  return updates;
}

async function summarizeRoleMenuUpdates(guild, p) {
  const { getAutoroleOptions } = require('../database/db');
  const roleName = id => guild.roles.cache.get(id)?.name || id;
  const idsOf = options => new Set(options.flatMap(o => String(o.role_id).split(',').filter(Boolean)));
  const summary = [`Serveur : ${guild.name}`, ...(await validateRoleMenuUpdates(guild, p)).map(u => {
    const options = [...u.options, ...u.selectors.flatMap(s => s.options)];
    const before = idsOf(getAutoroleOptions(u.record.message_id)), after = idsOf(options);
    const added = [...after].filter(id => !before.has(id)), removed = [...before].filter(id => !after.has(id));
    const described = options.filter(o => o.description).length;
    const texts = [`« ${u.title} » dans #${u.channel.name}`, u.options.length ? 'boutons : ' + u.options.map(o => `${o.label} → ${o.role_id.split(',').map(roleName).join(' + ')}`).join(' ; ') : `${options.length} choix`];
    if (described) texts.push(`${described} descriptions`);
    if (added.length) texts.push('rôles ajoutés : ' + added.map(roleName).join(', '));
    if (removed.length) texts.push('rôles retirés du menu : ' + removed.map(roleName).join(', '));
    if (!added.length && !removed.length) texts.push('mêmes rôles');
    if ((u.record.required_role_id || null) !== (u.required_role_id || null)) texts.push('prérequis : ' + (u.required_role_id ? roleName(u.required_role_id) : 'aucun'));
    return '• Modifier ' + texts.join(', ');
  }), '• Les membres gardent leurs rôles'].join('\n');
  if (summary.length > 1600) throw new Error('Proposition trop longue pour être relue en message privé : réduisez-la.');
  return summary;
}

async function updateRoleMenus(guild, p) {
  await validateRoleMenuUpdates(guild, p);
  const done = [];
  for (const m of p.messages) {
    try { done.push(...(await updateRoleMenuMessage(guild, m)).messageIds); } catch (error) { throw new Error(`${done.length} message(s) modifié(s) sur ${p.messages.length}, puis échec : ${error.message}`); }
  }
  return { id: guild.id, name: `${done.length} messages modifiés`, messageIds: done };
}

function describeMessage(guild, m) {
  const roleName = id => guild.roles.cache.get(id)?.name || id;
  const required = m.required_role_name || (m.required_role_id && roleName(m.required_role_id));
  const content = m.type === 'buttons'
    ? m.options.map(o => `bouton « ${o.label} » → ${[...o.role_id.split(',').filter(Boolean).map(roleName), ...(o.new_role ? [o.new_role] : [])].join(' + ')}`)
    : m.selectors.map(s => `${s.placeholder} (${s.options.length}${s.required_role_id ? ', prérequis ' + roleName(s.required_role_id) : ''})`);
  return `• Publier « ${m.title} »${m.roles_command ? ' (repris par /roles)' : ''}${required ? ` (prérequis : ${required})` : ' (SANS prérequis)'} : ${content.join(', ')}`;
}

/** Vérifie la publication de menus dans un salon texte existant. */
function validateRoleMenuPublication(guild, p) {
  if (!guild.members.me?.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('Permission manquante pour le bot : Gérer les rôles');
  const channel = SNOWFLAKE.test(String(p.channelId || '')) ? guild.channels.cache.get(String(p.channelId)) : null;
  if (!channel || channel.type !== ChannelType.GuildText) throw new Error('Salon texte introuvable.');
  if (p.nsfw !== undefined && p.nsfw !== true) throw new Error('nsfw ne peut qu\'être activé par cette action.');
  const newRoles = [];
  const messages = list(p.messages, 'Messages', 5).map(m => validateMenuMessage(guild, m, newRoles));
  if (guild.roles.cache.size + newRoles.length > 250) throw new Error('Limite de 250 rôles atteinte.');
  return { channel, setNsfw: p.nsfw === true && !channel.nsfw, newRoles, messages };
}

function summarizeRoleMenuPublication(guild, u) {
  const summary = [
    `Serveur : ${guild.name}`,
    `• Salon existant : #${u.channel.name} (aucun ancien message supprimé)`,
    ...(u.setNsfw ? ['• Marquer ce salon NSFW'] : []),
    u.newRoles.length ? `• Créer ${u.newRoles.length} rôle(s) sans permission : ${u.newRoles.join(', ')}` : '• Aucun nouveau rôle',
    ...u.messages.map(m => describeMessage(guild, m))
  ].join('\n');
  if (summary.length > 1300) throw new Error('Proposition trop longue pour être relue en message privé : réduisez-la.');
  return summary;
}

/** Résumé lisible pour la demande d'approbation (1300 caractères maximum). */
function summarizeRoleMenuChannel(guild, p) {
  const lines = [
    `Serveur : ${guild.name}`,
    `• Créer le salon « ${p.name} », visible uniquement par les administrateurs${p.nsfw ? ', NSFW' : ''}`,
    p.newRoles.length ? `• Créer ${p.newRoles.length} rôle(s) sans permission : ${p.newRoles.join(', ')}` : '• Aucun nouveau rôle',
    ...p.messages.map(m => describeMessage(guild, m))
  ];
  const summary = lines.join('\n');
  if (summary.length > 1300) throw new Error('Proposition trop longue pour être relue en message privé : réduisez-la.');
  return summary;
}

/** Crée les rôles manquants puis publie les messages. openChannel fournit le salon et sait annuler ce qu'il a fait. */
async function publishMessages(guild, p, reason, openChannel) {
  const { deleteAutoroleEmbed } = require('../database/db');
  const createdRoles = [];
  const sent = [];
  let opened = null;
  try {
    const roleIds = new Map();
    for (const name of p.newRoles) {
      const role = await guild.roles.create({ name, permissions: [], reason });
      createdRoles.push(role);
      roleIds.set(name, role.id);
    }
    const resolve = ({ new_role, ...o }) => ({ ...o, role_id: [...o.role_id.split(',').filter(Boolean), ...(new_role ? [roleIds.get(new_role)] : [])].join(',') });
    opened = await openChannel();
    for (const m of p.messages) {
      const ready = {
        ...m, required_role_id: m.required_role_id || roleIds.get(m.required_role_name) || null,
        options: m.options.map(resolve), selectors: m.selectors.map(s => ({ ...s, options: s.options.map(resolve) }))
      };
      const messageId = await sendMenuMessage(guild, opened.channel.id, ready);
      sent.push(messageId);
      saveMenuMessage(guild, opened.channel.id, messageId, ready);
    }
    return { id: opened.channel.id, name: opened.channel.name, messageIds: sent, createdRoles: createdRoles.map(r => ({ id: r.id, name: r.name })) };
  } catch (error) {
    const leftovers = [];
    for (const id of sent) {
      try { deleteAutoroleEmbed(guild.id, id); } catch (_) {}
    }
    if (opened) await opened.undo(sent).catch(() => leftovers.push('salon ' + opened.channel.name));
    for (const role of createdRoles) await role.delete('Annulation : ' + reason).catch(() => leftovers.push('rôle ' + role.name));
    throw new Error(error.message + (leftovers.length ? ' À vérifier à la main : ' + leftovers.join(', ') : ' Tout a été annulé.'));
  }
}

/** Nouveau salon privé. Tout est revérifié ici : les rôles ont pu changer depuis la préparation. */
async function publishRoleMenuChannel(guild, payload, reason) {
  const p = validateRoleMenuChannel(guild, payload);
  return publishMessages(guild, p, reason, async () => {
    const channel = await guild.channels.create({
      name: p.name, type: ChannelType.GuildText, parent: p.parentId || undefined, nsfw: p.nsfw,
      permissionOverwrites: [{ id: guild.id, deny: [PermissionFlagsBits.ViewChannel] }], reason
    });
    return { channel, undo: () => channel.delete('Annulation : ' + reason) };
  });
}

/** Salon existant : ses permissions et ses anciens messages ne sont pas touchés. */
async function publishRoleMenus(guild, payload, reason) {
  const p = validateRoleMenuPublication(guild, payload);
  return publishMessages(guild, p, reason, async () => {
    if (p.setNsfw) await p.channel.edit({ nsfw: true, reason });
    return {
      channel: p.channel,
      undo: async sent => {
        for (const id of sent) await p.channel.messages.delete(id);
        if (p.setNsfw) await p.channel.edit({ nsfw: false, reason: 'Annulation : ' + reason });
      }
    };
  });
}

/** Messages de bots contenant des boutons, menus ou réactions, parmi les 100 derniers d'un salon. */
async function listRoleMenus(guild, channelId) {
  const channel = guild.channels.cache.get(channelId);
  if (!channel || channel.type !== ChannelType.GuildText) throw new Error('Salon texte introuvable.');
  const { getAutoroleEmbeds, getAutoroleOptions } = require('../database/db');
  const known = new Map(getAutoroleEmbeds(guild.id).map(e => [e.message_id, e]));
  const roleNames = value => String(value || '').split(',').filter(Boolean).map(id => ({ id, name: guild.roles.cache.get(id)?.name || 'Rôle supprimé' }));
  const messages = await channel.messages.fetch({ limit: 100 });
  return [...messages.values()]
    .filter(m => m.author.bot && (m.components.length > 0 || m.reactions.cache.size > 0))
    .sort((a, b) => a.createdTimestamp - b.createdTimestamp)
    .map(m => ({
      messageId: m.id, author: m.author.username, ownMessage: m.author.id === guild.members.me.id,
      title: m.embeds[0]?.title || null, createdAt: new Date(m.createdTimestamp).toISOString(),
      menus: m.components.flatMap(row => (row.components || []).map(c => c.placeholder || c.label || 'composant')),
      reactions: m.reactions.cache.size, registered: known.has(m.id), requiredRoleId: known.get(m.id)?.required_role_id || null,
      options: known.has(m.id) ? getAutoroleOptions(m.id).map(o => ({ label: o.label, roles: roleNames(o.role_id) })) : []
    }));
}

const plain = name => String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Textes publiés par le bot lui-même dans les salons d'accueil. Les messages des membres ne sont jamais renvoyés. */
async function listOwnTexts(guild) {
  const channels = [...guild.channels.cache.values()].filter(c => c.type === ChannelType.GuildText && /\b(?:reglement|regles?|infos?|roles?)\b/.test(plain(c.name))).slice(0, 15);
  const found = await Promise.all(channels.map(async c => {
    const messages = await c.messages.fetch({ limit: 100 }).catch(() => null);
    if (!messages) return [];
    return [...messages.values()].filter(m => m.author.id === guild.members.me.id).sort((a, b) => a.createdTimestamp - b.createdTimestamp).slice(-20).map(m => ({
      channelId: c.id, channelName: c.name, messageId: m.id, content: m.content || '',
      embeds: m.embeds.map(e => ({ title: e.title || null, description: e.description || null, fields: (e.fields || []).map(f => ({ name: f.name, value: f.value })), color: e.hexColor || null, image: e.image?.url || null, thumbnail: e.thumbnail?.url || null, footer: e.footer?.text || null })),
      buttons: m.components.flatMap(row => (row.components || []).map(x => x.label || x.placeholder || 'composant'))
    }));
  }));
  return found.flat();
}

/** Menus de rôles des salons concernés : ceux enregistrés par le bot et ceux dont le nom parle de rôles. */
async function listAllRoleMenus(guild) {
  const { getAutoroleEmbeds } = require('../database/db');
  const known = new Set(getAutoroleEmbeds(guild.id).map(e => e.channel_id));
  const channels = [...guild.channels.cache.values()].filter(c => c.type === ChannelType.GuildText && (known.has(c.id) || /\broles?\b/.test(plain(c.name)))).slice(0, 20);
  const found = await Promise.all(channels.map(c => listRoleMenus(guild, c.id).catch(() => []).then(menus => menus.map(m => ({ channelId: c.id, channelName: c.name, ...m })))));
  return found.flat();
}

/** Seuls les menus de rôles et les textes sans bouton publiés par le bot lui-même peuvent être supprimés. */
async function validateRoleMenuDeletion(guild, p) {
  const ids = [...new Set(list(p.messageIds, 'Messages à supprimer', 10).map(String))];
  const channel = SNOWFLAKE.test(String(p.channelId || '')) ? guild.channels.cache.get(String(p.channelId)) : null;
  if (!channel || channel.type !== ChannelType.GuildText) throw new Error('Salon texte introuvable.');
  const { getAutoroleEmbeds } = require('../database/db');
  const known = new Map(getAutoroleEmbeds(guild.id).map(e => [e.message_id, e]));
  const targets = [];
  for (const id of ids) {
    if (!SNOWFLAKE.test(id)) throw new Error('Identifiant de message invalide.');
    const message = await channel.messages.fetch(id).catch(() => null);
    if (!message || message.author.id !== guild.members.me.id) throw new Error('Message introuvable dans ce salon, ou non publié par le bot : ' + id);
    const isMenu = known.has(id) || message.components.length === 0 || message.components.some(row => (row.components || []).some(c => String(c.customId || '').startsWith('autorole_')));
    if (!isMenu) throw new Error('Ce message n\'est pas un menu de rôles : ' + id);
    targets.push({ message, title: message.embeds[0]?.title || known.get(id)?.title || message.content || message.embeds[0]?.description || 'Sans titre' });
  }
  return { channel, targets };
}

function summarizeRoleMenuDeletion(guild, u) {
  return [`Serveur : ${guild.name}`, `• Supprimer définitivement ${u.targets.length} message(s) du bot dans #${u.channel.name} :`,
    ...u.targets.map(t => `   – « ${t.title.slice(0, 80)} »`), '• Les membres gardent leurs rôles, le salon et ses autres messages restent'].join('\n').slice(0, 1300);
}

async function deleteRoleMenus(guild, payload) {
  const u = await validateRoleMenuDeletion(guild, payload);
  const { deleteAutoroleEmbed } = require('../database/db');
  const done = [];
  for (const { message } of u.targets) {
    try { await message.delete(); } catch (error) { throw new Error(`${done.length} message(s) supprimé(s) sur ${u.targets.length}, puis échec : ${error.message}`); }
    deleteAutoroleEmbed(guild.id, message.id);
    done.push(message.id);
  }
  return { id: u.channel.id, name: u.channel.name, messageIds: done };
}

module.exports = { summarizeRoleMenuUpdates, updateRoleMenus, listOwnTexts, listAllRoleMenus, validateRoleMenuDeletion, summarizeRoleMenuDeletion, deleteRoleMenus, validateRoleMenuChannel, summarizeRoleMenuChannel, publishRoleMenuChannel, validateRoleMenuUpdate, summarizeRoleMenuUpdate, updateRoleMenuMessage, validateRoleMenuPublication, summarizeRoleMenuPublication, publishRoleMenus, listRoleMenus };
