/**
 * Dans une suite privée, mentionner le rôle Admin ou Modérateur (réglés dans les permissions du dashboard)
 * lui donne accès au salon. Aucun autre salon, rôle ou membre n'est concerné.
 */
async function grantStaffAccessOnPing(message) {
  // Lu dans le texte : un rôle non mentionnable peut manquer dans message.mentions.roles
  const mentioned = new Set([...String(message.content || '').matchAll(/<@&(\d{17,20})>/g)].map(m => m[1]));
  if (mentioned.size === 0) return [];

  const { getPrivateSuiteByChannel, getPermissionsConfig } = require('../database/db');
  if (!getPrivateSuiteByChannel(message.channel.id)) return [];

  const config = getPermissionsConfig(message.guild.id);
  const granted = [];
  for (const roleId of new Set([config.admin_role_id, config.modo_role_id])) {
    if (!roleId || roleId === message.guild.id || !mentioned.has(roleId) || !message.guild.roles.cache.has(roleId)) continue;
    await message.channel.permissionOverwrites.create(roleId, {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true,
      EmbedLinks: true,
      AttachFiles: true
    });
    granted.push(roleId);
  }
  return granted;
}

module.exports = { grantStaffAccessOnPing };
