/**
 * Dans une suite privée ou un ticket ouvert, mentionner le staff lui donne accès au salon :
 * - le rôle Admin ou Modérateur (réglés dans les permissions du dashboard) ;
 * - un membre qui possède l'un de ces deux rôles.
 * Aucun autre salon, rôle ou membre n'est concerné.
 */
const ACCESS = {
  ViewChannel: true,
  SendMessages: true,
  ReadMessageHistory: true,
  EmbedLinks: true,
  AttachFiles: true
};

async function grantStaffAccessOnPing(message) {
  // Rôles lus dans le texte : un rôle non mentionnable peut manquer dans message.mentions.roles
  const mentionedRoles = new Set([...String(message.content || '').matchAll(/<@&(\d{17,20})>/g)].map(m => m[1]));
  const mentionedMembers = [...(message.mentions?.members?.values() || [])];
  if (mentionedRoles.size === 0 && mentionedMembers.length === 0) return [];

  const { getPrivateSuiteByChannel, getActiveTicket, getPermissionsConfig } = require('../database/db');
  if (!getPrivateSuiteByChannel(message.channel.id) && !getActiveTicket(message.channel.id)) return [];

  // Échange privé avec le fondateur : une mention n'y ouvre jamais l'accès au staff
  if (require('./privateTickets').isPrivateTicket(message.channel.id)) return [];

  const config = getPermissionsConfig(message.guild.id);
  const staffRoles = [...new Set([config.admin_role_id, config.modo_role_id])]
    .filter(id => id && id !== message.guild.id && message.guild.roles.cache.has(id));

  const targets = [
    ...staffRoles.filter(id => mentionedRoles.has(id)),
    ...mentionedMembers
      .filter(m => !m.user.bot && m.id !== message.author.id && staffRoles.some(id => m.roles.cache.has(id)))
      .map(m => m.id)
  ];
  // edit complète les permissions existantes de la cible au lieu de les remplacer
  for (const id of targets) await message.channel.permissionOverwrites.edit(id, ACCESS);
  return targets;
}

module.exports = { grantStaffAccessOnPing };
