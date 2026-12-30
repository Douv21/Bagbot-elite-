/** Rôle « pas de ping dans les actions » : le pseudo reste affiché, mais Discord n'envoie aucune notification. */
const { MessageFlags } = require('discord.js');
const { db } = require('../database/db');

db.prepare('CREATE TABLE IF NOT EXISTS action_ping_config (guild_id TEXT PRIMARY KEY, no_ping_role_id TEXT)').run();

const getNoPingRole = guildId => db.prepare('SELECT no_ping_role_id FROM action_ping_config WHERE guild_id = ?').get(guildId)?.no_ping_role_id || null;

function setNoPingRole(guildId, roleId) {
  if (roleId && !/^\d{17,20}$/.test(roleId)) throw new Error('Rôle invalide.');
  db.prepare('INSERT INTO action_ping_config (guild_id, no_ping_role_id) VALUES (?, ?) ON CONFLICT(guild_id) DO UPDATE SET no_ping_role_id = excluded.no_ping_role_id').run(guildId, roleId || null);
}

async function hasNoPingRole(guild, userId) {
  const roleId = getNoPingRole(guild.id);
  if (!roleId) return false;
  const member = guild.members.cache.get(userId) || await guild.members.fetch(userId).catch(() => null);
  return Boolean(member?.roles.cache.has(roleId));
}

/** Sur un serveur, son rôle fait foi. En message privé, il suffit de l'avoir sur l'un des serveurs du bot. */
async function refusesActionPing(interaction, target) {
  try {
    if (interaction.guild) return await hasNoPingRole(interaction.guild, target.id);
    for (const { guild_id: guildId } of db.prepare('SELECT guild_id FROM action_ping_config WHERE no_ping_role_id IS NOT NULL').all()) {
      const guild = interaction.client?.guilds?.cache.get(guildId);
      if (guild && await hasNoPingRole(guild, target.id)) return true;
    }
  } catch (error) {
    console.warn('[Actions] Lecture du rôle sans ping :', error.message);
  }
  return false;
}

/** À passer dans allowedMentions du message d'une action. */
async function actionMentions(interaction, target) {
  return { parse: [], users: target && !await refusesActionPing(interaction, target) ? [target.id] : [] };
}

/** Message privé d'une action : remis sans notification si la personne ne veut pas de ping. */
async function actionDmFlags(interaction, target) {
  return await refusesActionPing(interaction, target) ? { flags: [MessageFlags.SuppressNotifications] } : {};
}

module.exports = { getNoPingRole, setNoPingRole, refusesActionPing, actionMentions, actionDmFlags };
