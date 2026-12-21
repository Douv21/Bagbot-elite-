const { db } = require('../database/db');

/**
 * GIF d'une action en message privé : seulement ceux des serveurs que les deux personnes partagent.
 * S'il n'y en a aucun, on reprend les GIF de la même action sur les autres serveurs.
 */
async function getDmActionGifs(actionName, user, target) {
  const guildIds = [];
  for (const guild of user?.client?.guilds?.cache?.values() || []) {
    const has = async u => !u || guild.members.cache.has(u.id) || !!(await guild.members.fetch(u.id).catch(() => null));
    if (await has(user) && await has(target)) guildIds.push(guild.id);
  }
  if (guildIds.length) {
    const marks = guildIds.map(() => '?').join(',');
    const shared = db.prepare(`SELECT * FROM action_gifs WHERE action_name = ? AND guild_id IN (${marks})`).all(actionName, ...guildIds);
    if (shared.length) return shared;
  }
  // Aucun GIF sur un serveur commun : ceux de la même action, tous serveurs confondus
  return db.prepare('SELECT * FROM action_gifs WHERE action_name = ?').all(actionName);
}

module.exports = { getDmActionGifs };
