/**
 * Salons « à la demande » (pont MCP) : ils ne s'affichent qu'aux membres qui choisissent un rôle dans un menu.
 * Le rôle choisi peut l'être avant la validation par le staff : l'accès passe donc par gated_access (rôle choisi ET rôle validé).
 */
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { loadMembers, syncGuild } = require('./gatedAccess');
const { arrangeRoles } = require('./roleArranger');
const { validateRoleMenuUpdate, updateRoleMenuMessage } = require('./roleMenuPublisher');
const { readMenu } = require('./actionPingSetup');

async function validateOptIn(guild, p) {
  const me = guild.members.me;
  for (const [bit, label] of [[PermissionFlagsBits.ManageChannels, 'Gérer les salons'], [PermissionFlagsBits.ManageRoles, 'Gérer les rôles']]) if (!me?.permissions.has(bit)) throw new Error('Permission manquante pour le bot : ' + label);
  const required = guild.roles.cache.get(String(p.requiredRoleId || ''));
  if (!required || required.id === guild.id) throw new Error('Rôle validé par le staff introuvable.');
  const ids = [...new Set((Array.isArray(p.channelIds) ? p.channelIds : []).map(String))];
  if (!ids.length || ids.length > 10) throw new Error('Entre 1 et 10 salons attendus.');
  const channels = ids.map(id => {
    const channel = guild.channels.cache.get(id);
    if (!channel || ![ChannelType.GuildText, ChannelType.GuildForum, ChannelType.GuildVoice, ChannelType.GuildAnnouncement].includes(channel.type)) throw new Error('Salon introuvable : ' + id);
    if (!channel.permissionOverwrites.cache.get(required.id)?.allow.has(PermissionFlagsBits.ViewChannel)) throw new Error(`« ${required.name} » n'ouvre pas #${channel.name}.`);
    return channel;
  });
  // Le rôle du choix peut déjà exister : ceux qui l'ont gardent alors l'accès
  const existing = p.roleId ? guild.roles.cache.get(String(p.roleId)) : null;
  if (p.roleId && (!existing || existing.managed || existing.id === guild.id || existing.id === required.id)) throw new Error('Rôle du choix invalide.');
  const names = (existing ? [p.accessRoleName] : [p.roleName, p.accessRoleName]).map(name => {
    if (typeof name !== 'string' || !name.trim() || name.length > 100) throw new Error('Nom de rôle invalide.');
    if (guild.roles.cache.some(r => r.name === name.trim())) throw new Error(`Un rôle « ${name.trim()} » existe déjà.`);
    return name.trim();
  });
  if (names[0] === names[1]) throw new Error('Les deux rôles doivent avoir des noms différents.');
  if (p.color !== undefined && !/^#[0-9a-f]{6}$/i.test(p.color)) throw new Error('Couleur invalide (format #RRGGBB).');
  const anchor = guild.roles.cache.get(String(p.afterRoleId || ''));
  if (!anchor || anchor.id === guild.id || anchor.position >= me.roles.highest.position) throw new Error('Rôle repère invalide.');
  if (!p.menu || typeof p.menu.label !== 'string' || !p.menu.label.trim() || p.menu.label.length > 80 || String(p.menu.description || '').length > 100) throw new Error('Choix du menu invalide.');
  const { payload } = readMenu(guild, p.menu, existing?.id || null);
  payload.selectors.forEach(s => { s.options = s.options.filter(o => o.role_id); });
  if (payload.selectors.find(s => s.placeholder === p.menu.placeholder).options.length >= 25) throw new Error('Ce menu a déjà 25 choix.');
  const menu = await validateRoleMenuUpdate(guild, payload);
  const holders = existing ? [...(await loadMembers(guild)).values()].filter(m => m.roles.cache.has(existing.id) && m.roles.cache.has(required.id)).length : 0;
  return { required, channels, existing, names, anchor, menu, holders };
}

async function summarizeOptIn(guild, p) {
  const u = await validateOptIn(guild, p);
  return [`Serveur : ${guild.name}`,
    `• Afficher ${u.channels.map(c => '#' + c.name).join(' et ')} seulement aux membres qui choisissent « ${p.menu.label} »`,
    `• ⚠️ Ces salons disparaissent pour les autres membres jusqu'à ce qu'ils fassent ce choix`,
    u.existing ? `• Le choix donne le rôle existant « ${u.existing.name} » : ${u.holders} membre(s) l'ont déjà et gardent l'accès` : `• Créer « ${u.names[0]} », donné par le choix`,
    `• Créer « ${u.names.at(-1)} », l'accès, donné par le bot si la personne a aussi ${u.required.name}`,
    `• Placer le(s) nouveau(x) rôle(s) sous « ${u.anchor.name} »`,
    `• Ajouter le choix au menu « ${p.menu.placeholder} » dans #${u.menu.channel.name} et dans /roles`,
    '• Aucun message supprimé'].join('\n').slice(0, 1300);
}

async function setupOptIn(guild, p, reason) {
  const u = await validateOptIn(guild, p);
  const { db } = require('../database/db');
  const created = [], changed = [];
  try {
    for (const name of u.names) created.push(await guild.roles.create({ name, color: p.color, permissions: [], mentionable: false, hoist: false, reason }));
    const access = created.at(-1), choice = u.existing || created[0];
    db.prepare('INSERT INTO gated_access (guild_id, source_role_id, required_role_id, access_role_id) VALUES (?, ?, ?, ?)').run(guild.id, choice.id, u.required.id, access.id);
    await syncGuild(guild);
    await arrangeRoles(guild, { groups: [{ afterRoleId: u.anchor.id, roles: created.map(r => ({ roleId: r.id })) }] }, reason);
    for (const channel of u.channels) {
      const bits = channel.permissionOverwrites.cache.get(u.required.id).allow.bitfield;
      await channel.permissionOverwrites.edit(access.id, Object.fromEntries(Object.entries(PermissionFlagsBits).filter(([, bit]) => (bits & bit) === bit).map(([name]) => [name, true])), { reason });
      changed.push(channel);
      await channel.permissionOverwrites.edit(u.required.id, { ViewChannel: null }, { reason });
    }
    // En dernier : le choix n'apparaît qu'une fois tout le reste en place
    await updateRoleMenuMessage(guild, readMenu(guild, p.menu, choice.id).payload);
    return { id: access.id, name: access.name, createdRoles: created.map(r => ({ id: r.id, name: r.name })) };
  } catch (error) {
    const leftovers = [];
    for (const channel of changed) await channel.permissionOverwrites.edit(u.required.id, { ViewChannel: true }, { reason: 'Annulation' }).catch(() => leftovers.push('accès à #' + channel.name));
    for (const role of created) db.prepare('DELETE FROM gated_access WHERE guild_id = ? AND access_role_id = ?').run(guild.id, role.id);
    for (const role of created) await role.delete('Annulation').catch(() => leftovers.push('rôle ' + role.name));
    throw new Error(error.message + (leftovers.length ? ' À vérifier à la main : ' + leftovers.join(', ') : ' Tout a été annulé.'));
  }
}

module.exports = { validateOptIn, summarizeOptIn, setupOptIn };
