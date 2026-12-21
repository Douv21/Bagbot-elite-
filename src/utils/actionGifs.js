const { db } = require('../database/db');

/**
 * GIF d'une action en message privé : seulement ceux des serveurs que les deux personnes partagent.
 * Les GIF d'autres serveurs, parfois rangés sous la mauvaise action, ne s'affichent plus.
 */
async function getDmActionGifs(actionName, user, target) {
  const guildIds = [];
  for (const guild of user?.client?.guilds?.cache?.values() || []) {
    const has = async u => !u || guild.members.cache.has(u.id) || !!(await guild.members.fetch(u.id).catch(() => null));
    if (await has(user) && await has(target)) guildIds.push(guild.id);
  }
  if (!guildIds.length) return [];
  const marks = guildIds.map(() => '?').join(',');
  return db.prepare(`SELECT * FROM action_gifs WHERE action_name = ? AND guild_id IN (${marks})`).all(actionName, ...guildIds);
}

module.exports = { getDmActionGifs };
