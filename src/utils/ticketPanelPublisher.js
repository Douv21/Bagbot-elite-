/** Tickets pour le pont MCP : lecture des catégories, publication d'un panneau, réglage des rôles d'une catégorie. */
const { ChannelType, PermissionFlagsBits } = require('discord.js');

const SNOWFLAKE = /^\d{17,20}$/;
const SELECTORS = ['buttons', 'select', 'single_button'];
const ROLE_FIELDS = { memberRolesAdd: 'member_roles_add', memberRolesRemove: 'member_roles_remove', certifyRolesAdd: 'certify_roles_add', certifyRolesRemove: 'certify_roles_remove' };
// Permissions qu'un rôle distribué par un bouton de ticket peut porter sans danger
const HARMLESS = ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'Connect', 'Speak', 'AttachFiles', 'EmbedLinks', 'AddReactions', 'UseApplicationCommands', 'ChangeNickname', 'UseExternalEmojis', 'UseExternalStickers', 'SendMessagesInThreads', 'CreatePublicThreads', 'Stream', 'UseVAD', 'SendVoiceMessages', 'SendPolls']
  .reduce((bits, name) => bits | PermissionFlagsBits[name], 0n);

const parse = value => { try { return JSON.parse(value || '[]') || []; } catch (_) { return []; } };
const roleRef = (guild, id) => ({ id, name: guild.roles.cache.get(id)?.name || 'Rôle supprimé' });

function listTickets(guild) {
  const { getTicketOptions, db } = require('../database/db');
  return {
    options: getTicketOptions(guild.id).map(o => ({
      id: o.id, value: o.value, label: o.label, emoji: o.emoji, menuDescription: o.menu_description || null, private: o.private === 1,
      category: guild.channels.cache.get(o.category_id)?.name || null,
      requiredRole: SNOWFLAKE.test(o.required_role_id || '') ? roleRef(guild, o.required_role_id) : null,
      supportRoles: parse(o.support_roles).map(id => roleRef(guild, id)),
      ...Object.fromEntries(Object.entries(ROLE_FIELDS).map(([key, column]) => [key, parse(o[column]).map(id => roleRef(guild, id))])),
      showMemberButton: o.show_member_button !== 0, showCertifyButton: o.show_certify_button !== 0,
      requireAgeVerification: Boolean(o.require_age_verification), minAgeRequired: o.min_age_required ?? null,
      ageVerifiedRole: SNOWFLAKE.test(o.age_verified_role_id || '') ? roleRef(guild, o.age_verified_role_id) : null
    })),
    panels: db.prepare('SELECT * FROM ticket_panels WHERE guild_id = ?').all(guild.id).map(p => ({
      id: p.id, title: p.title, channelId: p.channel_id, channelName: guild.channels.cache.get(p.channel_id)?.name || null,
      messageId: p.message_id, selectorType: p.selector_type, optionValues: parse(p.allowed_options)
    }))
  };
}

function findOption(guild, id) {
  const { getTicketOptions } = require('../database/db');
  const option = getTicketOptions(guild.id).find(o => o.id === Number(id));
  if (!option) throw new Error('Catégorie de ticket introuvable : ' + id);
  return option;
}

function validateTicketPanel(guild, p) {
  const channel = guild.channels.cache.get(String(p.channelId || ''));
  if (!channel || channel.type !== ChannelType.GuildText) throw new Error('Salon texte introuvable.');
  const field = (value, label, max) => {
    if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${label} invalide (${max} caractères maximum).`);
    return value.trim();
  };
  const selectorType = p.selectorType || 'buttons';
  if (!SELECTORS.includes(selectorType)) throw new Error('Type de panneau invalide.');
  if (p.color !== undefined && !/^#[0-9a-f]{6}$/i.test(p.color)) throw new Error('Couleur invalide (format #RRGGBB).');
  // Sans choix explicite, le bot afficherait toutes les catégories
  if (!Array.isArray(p.optionIds) || p.optionIds.length === 0 || p.optionIds.length > (selectorType === 'buttons' ? 5 : 25)) throw new Error('Indiquez les catégories de tickets à proposer.');
  const options = [...new Set(p.optionIds.map(Number))].map(id => findOption(guild, id));
  return { channel, title: field(p.title, 'Titre', 256), description: field(p.description, 'Description', 2000), color: p.color || '#5865F2', selectorType, options };
}

function summarizeTicketPanel(guild, u) {
  return [
    `Serveur : ${guild.name}`,
    `• Publier le panneau « ${u.title} » dans #${u.channel.name}`,
    ...u.options.map(o => `• Ticket « ${o.label} »${SNOWFLAKE.test(o.required_role_id || '') ? ` (réservé à ${roleRef(guild, o.required_role_id).name})` : ' (ouvert à tous ceux qui voient le salon)'}`),
    '• Les panneaux existants ne changent pas'
  ].join('\n').slice(0, 1300);
}

async function publishTicketPanel(guild, client, payload) {
  const u = validateTicketPanel(guild, payload);
  const { addTicketPanel, deleteTicketPanel, db } = require('../database/db');
  const { sendOrUpdateTicketPanel } = require('./tickets');
  const panelId = addTicketPanel(guild.id, {
    title: u.title, description: u.description, color: u.color, thumbnail: 0, selector_type: u.selectorType,
    channel_id: u.channel.id, image_url: null, allowed_options: u.options.map(o => o.value)
  }).lastInsertRowid;
  let result;
  try { result = await sendOrUpdateTicketPanel(panelId, client, false); } catch (error) { result = { success: false, error: error.message }; }
  // Un envoi refusé par Discord ne remonte pas d'erreur : sans message enregistré, rien n'a été publié
  const messageId = db.prepare('SELECT message_id FROM ticket_panels WHERE id = ?').get(panelId)?.message_id;
  if (!result?.success || !messageId) {
    deleteTicketPanel(guild.id, panelId);
    throw new Error('Publication du panneau impossible : ' + (result?.error || 'envoi refusé par Discord.') + ' Rien n\'a été conservé.');
  }
  return { id: u.channel.id, name: u.channel.name, messageIds: [messageId], createdRoles: [] };
}

function validateTicketRoles(guild, p) {
  const option = findOption(guild, p.optionId);
  const me = guild.members.me;
  const changes = {};
  for (const [key, column] of Object.entries(ROLE_FIELDS)) {
    if (p[key] === undefined) continue;
    if (!Array.isArray(p[key]) || p[key].length > 10) throw new Error(`${key} invalide.`);
    changes[column] = [...new Set(p[key].map(String))];
    for (const id of changes[column]) {
      const role = guild.roles.cache.get(id);
      if (!role || role.id === guild.id || role.managed) throw new Error('Rôle invalide : ' + id);
      if (role.position >= me.roles.highest.position) throw new Error(`Le rôle « ${role.name} » est au-dessus du rôle du bot.`);
      if (key.endsWith('Add') && (BigInt(role.permissions.bitfield) & ~HARMLESS) !== 0n) throw new Error(`Le rôle « ${role.name} » donne des permissions de gestion : il ne peut pas être distribué par un ticket.`);
    }
  }
  if (p.requiredRoleId !== undefined) {
    if (p.requiredRoleId !== null && !guild.roles.cache.has(String(p.requiredRoleId))) throw new Error('Rôle requis introuvable.');
    changes.required_role_id = p.requiredRoleId === null ? null : String(p.requiredRoleId);
  }
  if (Object.keys(changes).length === 0) throw new Error('Aucun réglage à modifier.');
  return { option, changes };
}

function summarizeTicketRoles(guild, u) {
  const labels = { member_roles_add: 'Bouton Membre, ajoute', member_roles_remove: 'Bouton Membre, retire', certify_roles_add: 'Bouton Certifié, ajoute', certify_roles_remove: 'Bouton Certifié, retire' };
  return [
    `Serveur : ${guild.name}`,
    `• Régler la catégorie de ticket « ${u.option.label} »`,
    ...Object.entries(u.changes).map(([column, value]) => column === 'required_role_id'
      ? `• Réservée à : ${value ? roleRef(guild, value).name : 'tout le monde'}`
      : `• ${labels[column]} : ${value.map(id => roleRef(guild, id).name).join(', ') || 'rien'}`)
  ].join('\n').slice(0, 1300);
}

function applyTicketRoles(guild, payload) {
  const u = validateTicketRoles(guild, payload);
  const { db } = require('../database/db');
  const columns = Object.keys(u.changes);
  db.prepare(`UPDATE ticket_options SET ${columns.map(c => `${c} = ?`).join(', ')} WHERE guild_id = ? AND id = ?`)
    .run(...columns.map(c => (c === 'required_role_id' ? u.changes[c] : JSON.stringify(u.changes[c]))), guild.id, u.option.id);
  return { id: String(u.option.id), name: u.option.label };
}

/** Émojis, noms et textes de menu des catégories : les panneaux publiés sont modifiés sur place, sans être renvoyés. */
function validateTicketLook(guild, p) {
  if (!Array.isArray(p.items) || !p.items.length || p.items.length > 25) throw new Error('Entre 1 et 25 catégories de tickets.');
  const seen = new Set();
  const items = p.items.map(i => {
    const option = findOption(guild, i?.optionId);
    if (seen.has(option.id)) throw new Error('Catégorie citée deux fois.');
    seen.add(option.id);
    const next = { emoji: option.emoji || null, label: option.label, menu: option.menu_description || null };
    if (i.emoji !== undefined) {
      next.emoji = String(i.emoji).trim();
      // Un seul émoji : Discord refuse tout le panneau si l'un d'eux est invalide
      if (!/^(?:\p{RI}\p{RI}|\p{Extended_Pictographic}[\uFE0F\p{EMod}]*(?:\u200D\p{Extended_Pictographic}[\uFE0F\p{EMod}]*)*)$/u.test(next.emoji)) throw new Error(`Émoji invalide pour « ${option.label} ».`);
    }
    if (i.label !== undefined) {
      next.label = String(i.label).trim();
      if (!next.label || next.label.length > 80) throw new Error('Nom invalide (80 caractères maximum).');
    }
    if (i.menuDescription !== undefined) {
      next.menu = String(i.menuDescription).trim();
      if (!next.menu || next.menu.length > 100) throw new Error('Texte du menu invalide (100 caractères maximum).');
    }
    return { option, next };
  }).filter(({ option, next }) => next.emoji !== (option.emoji || null) || next.label !== option.label || next.menu !== (option.menu_description || null));
  if (!items.length) throw new Error('Ces émojis et ces noms sont déjà en place.');
  return items;
}
function summarizeTicketLook(guild, p) {
  return [`Serveur : ${guild.name}`, '• Présentation des tickets :',
    ...validateTicketLook(guild, p).map(({ option, next }) => `– ${option.emoji || '(sans émoji)'} ${option.label} → ${next.emoji || '(sans émoji)'} ${next.label}${next.menu !== (option.menu_description || null) ? ` : ${next.menu}` : ''}`),
    '• Les panneaux publiés sont mis à jour sur place, les tickets ouverts ne changent pas'].join('\n').slice(0, 1700);
}
async function applyTicketLook(guild, client, p) {
  const items = validateTicketLook(guild, p);
  const { db } = require('../database/db');
  const { sendOrUpdateTicketPanel } = require('./tickets');
  const save = db.prepare('UPDATE ticket_options SET emoji = ?, label = ?, menu_description = ? WHERE guild_id = ? AND id = ?');
  db.transaction(() => { for (const { option, next } of items) save.run(next.emoji, next.label, next.menu, guild.id, option.id); })();
  const failed = [];
  // Un panneau dont le salon n'existe plus est laissé de côté
  for (const panel of db.prepare('SELECT id, title, channel_id FROM ticket_panels WHERE guild_id = ?').all(guild.id)) {
    if (!guild.channels.cache.has(panel.channel_id)) continue;
    const result = await sendOrUpdateTicketPanel(panel.id, client, false).catch(error => ({ success: false, error: error.message }));
    if (!result?.success) failed.push(panel.title);
  }
  return { id: guild.id, name: `${items.length} catégorie(s) de tickets mises à jour${failed.length ? `, panneau non actualisé : ${failed.join(', ')}` : ''}` };
}

module.exports = { validateTicketLook, summarizeTicketLook, applyTicketLook, HARMLESS, listTickets, validateTicketPanel, summarizeTicketPanel, publishTicketPanel, validateTicketRoles, summarizeTicketRoles, applyTicketRoles };
