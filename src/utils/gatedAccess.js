/**
 * Accès conditionnel : un salon ne s'ouvre qu'aux membres qui ont un rôle choisi (ex. « femme ») ET un rôle validé
 * par le staff (ex. « membres »). Discord ne sachant pas exiger deux rôles, le bot gère un rôle d'accès dédié.
 * Ce rôle d'accès est entièrement piloté par le bot : le donner ou le retirer à la main est sans effet durable.
 */
const { ChannelType, PermissionFlagsBits } = require('discord.js');

const SNOWFLAKE = /^\d{17,20}$/;

function getRules(guildId) {
  return require('../database/db').db.prepare('SELECT * FROM gated_access WHERE guild_id = ?').all(guildId);
}

/** Rôles d'accès à ajouter et à retirer pour un membre, d'après toutes les règles du serveur. */
function computeChanges(member, rules) {
  const allowed = new Set(rules
    .filter(r => member.roles.cache.has(r.source_role_id) && member.roles.cache.has(r.required_role_id))
    .map(r => r.access_role_id));
  const managed = [...new Set(rules.map(r => r.access_role_id))].filter(id => member.guild.roles.cache.has(id));
  return {
    add: managed.filter(id => allowed.has(id) && !member.roles.cache.has(id)),
    remove: managed.filter(id => !allowed.has(id) && member.roles.cache.has(id))
  };
}

async function syncMember(member, rules = getRules(member.guild.id)) {
  if (rules.length === 0) return false;
  const { add, remove } = computeChanges(member, rules);
  if (remove.length) await member.roles.remove(remove, 'Accès conditionnel : condition non remplie');
  if (add.length) await member.roles.add(add, 'Accès conditionnel : conditions remplies');
  return add.length + remove.length > 0;
}

/** Liste complète des membres. Discord n'accepte qu'un chargement complet toutes les 30 s par serveur : le cache, tenu à jour en direct, sert ensuite. */
async function loadMembers(guild) {
  if (guild.members.cache.size >= guild.memberCount) return guild.members.cache;
  try {
    return await guild.members.fetch();
  } catch (error) {
    const seconds = Number(/Retry after ([\d.]+) seconds/i.exec(error.message || '')?.[1]);
    if (!seconds || seconds > 40) throw error;
    await new Promise(resolve => setTimeout(resolve, (seconds + 1) * 1000));
    return guild.members.cache.size >= guild.memberCount ? guild.members.cache : guild.members.fetch();
  }
}

/** Remet tous les membres en règle (démarrage du bot, ou création d'une règle). */
async function syncGuild(guild) {
  const rules = getRules(guild.id);
  if (rules.length === 0) return 0;
  const members = await loadMembers(guild);
  let changed = 0;
  for (const member of members.values()) if (await syncMember(member, rules)) changed++;
  return changed;
}

async function validateGatedAccess(guild, p) {
  const me = guild.members.me;
  for (const [permission, label] of [[PermissionFlagsBits.ManageChannels, 'Gérer les salons'], [PermissionFlagsBits.ManageRoles, 'Gérer les rôles']]) {
    if (!me?.permissions.has(permission)) throw new Error('Permission manquante pour le bot : ' + label);
  }
  const channel = SNOWFLAKE.test(String(p.channelId || '')) ? guild.channels.cache.get(String(p.channelId)) : null;
  if (!channel || ![ChannelType.GuildText, ChannelType.GuildForum].includes(channel.type)) throw new Error('Salon texte ou forum introuvable.');
  const sources = [...new Set((Array.isArray(p.sourceRoleIds) ? p.sourceRoleIds : []).map(String))];
  if (sources.length === 0 || sources.length > 5) throw new Error('Entre 1 et 5 rôles choisis attendus.');
  const required = guild.roles.cache.get(String(p.requiredRoleId || ''));
  if (!required || required.id === guild.id || sources.includes(required.id)) throw new Error('Rôle validé par le staff introuvable.');
  for (const id of sources) {
    if (!guild.roles.cache.has(id)) throw new Error('Rôle choisi introuvable.');
    if (!channel.permissionOverwrites.cache.get(id)?.allow.has(PermissionFlagsBits.ViewChannel)) throw new Error(`Le rôle « ${guild.roles.cache.get(id).name} » n'ouvre pas ce salon.`);
  }
  const accessRoleName = typeof p.accessRoleName === 'string' ? p.accessRoleName.trim() : '';
  if (!accessRoleName || accessRoleName.length > 100) throw new Error('Nom du rôle d\'accès invalide.');
  if (guild.roles.cache.some(r => r.name === accessRoleName)) throw new Error(`Un rôle « ${accessRoleName} » existe déjà.`);
  const members = await loadMembers(guild);
  const holders = [...members.values()].filter(m => sources.some(id => m.roles.cache.has(id)));
  const kept = holders.filter(m => m.roles.cache.has(required.id)).length;
  return { channel, sources, required, accessRoleName, kept, lost: holders.length - kept };
}

function summarizeGatedAccess(guild, u) {
  const names = u.sources.map(id => guild.roles.cache.get(id).name).join(' ou ');
  return [
    `Serveur : ${guild.name}`,
    `• Protéger #${u.channel.name} : il faudra ${names} ET ${u.required.name}`,
    `• Créer le rôle « ${u.accessRoleName} », sans permission générale, géré automatiquement par le bot`,
    `• ${u.kept} personne(s) gardent l'accès, ${u.lost} le perdent (sans ${u.required.name})`,
    '• Aucun message supprimé'
  ].join('\n').slice(0, 1300);
}

/** Le salon n'est modifié qu'une fois tous les membres en règle : personne ne perd l'accès entre-temps. */
async function setupGatedAccess(guild, payload, reason) {
  const u = await validateGatedAccess(guild, payload);
  const { db } = require('../database/db');
  const { channel } = u;
  let role = null;
  const cleared = [];
  try {
    role = await guild.roles.create({ name: u.accessRoleName, permissions: [], reason });
    const insert = db.prepare('INSERT INTO gated_access (guild_id, source_role_id, required_role_id, access_role_id) VALUES (?, ?, ?, ?)');
    db.transaction(() => u.sources.forEach(id => insert.run(guild.id, id, u.required.id, role.id)))();
    await syncGuild(guild);
    const allowed = u.sources.reduce((bits, id) => bits | channel.permissionOverwrites.cache.get(id).allow.bitfield, 0n);
    const names = Object.entries(PermissionFlagsBits).filter(([, bit]) => (allowed & bit) === bit).map(([name]) => name);
    await channel.permissionOverwrites.edit(role.id, Object.fromEntries(names.map(name => [name, true])), { reason });
    for (const id of u.sources) {
      await channel.permissionOverwrites.edit(id, { ViewChannel: null }, { reason });
      cleared.push(id);
    }
    return { id: channel.id, name: channel.name, createdRoles: [{ id: role.id, name: role.name }], messageIds: [] };
  } catch (error) {
    const leftovers = [];
    for (const id of cleared) await channel.permissionOverwrites.edit(id, { ViewChannel: true }, { reason: 'Annulation' }).catch(() => leftovers.push('accès de ' + guild.roles.cache.get(id)?.name));
    if (role) {
      db.prepare('DELETE FROM gated_access WHERE guild_id = ? AND access_role_id = ?').run(guild.id, role.id);
      await role.delete('Annulation').catch(() => leftovers.push('rôle ' + u.accessRoleName));
    }
    throw new Error(error.message + (leftovers.length ? ' À vérifier à la main : ' + leftovers.join(', ') : ' Tout a été annulé.'));
  }
}

module.exports = { loadMembers, computeChanges, syncMember, syncGuild, validateGatedAccess, summarizeGatedAccess, setupGatedAccess };
