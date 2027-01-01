/** Mise en quarantaine : retire les rôles (gardés pour plus tard) et donne le rôle d'isolement. */
const { db } = require('../database/db');

const quarantineRole = guild => {
  const config = db.prepare('SELECT * FROM quarantine_config WHERE guild_id = ?').get(guild.id);
  return { config, role: config?.role_id ? guild.roles.cache.get(config.role_id) || null : null };
};

/** Renvoie les rôles que le bot n'a pas pu retirer. */
async function isolate(member, reason) {
  const { guild } = member, { config, role } = quarantineRole(guild);
  if (!role) throw new Error('La quarantaine n\'est pas configurée sur ce serveur.');
  const top = guild.members.me.roles.highest.position;
  const current = [...member.roles.cache.values()].filter(r => r.id !== guild.id && r.id !== role.id);
  const removable = current.filter(r => !r.managed && r.position < top), fixed = current.filter(r => r.managed || r.position >= top);
  let saved = [];
  try { saved = JSON.parse(db.prepare('SELECT old_roles FROM quarantined_users WHERE guild_id = ? AND user_id = ?').get(guild.id, member.id)?.old_roles || '[]') || []; } catch (_) { /* sauvegarde illisible */ }
  if (!saved.length) db.prepare('INSERT OR REPLACE INTO quarantined_users (guild_id, user_id, old_roles) VALUES (?, ?, ?)').run(guild.id, member.id, JSON.stringify(removable.map(r => r.id)));
  try { await member.roles.set([...new Set([role.id, ...fixed.map(r => r.id)])]); } catch (_) {
    for (const r of removable) await member.roles.remove(r).catch(() => null);
    await member.roles.add(role.id);
  }
  const channel = config.channel_id ? guild.channels.cache.get(config.channel_id) : null;
  await channel?.send({ content: `☣️ <@${member.id}>, vous avez été mis en quarantaine pour la raison suivante : **${reason}**. Veuillez patienter ici qu'un modérateur examine votre situation.`, allowedMentions: { users: [member.id] } }).catch(error => console.error('[Quarantaine]', error.message));
  return { kept: fixed.map(r => r.name) };
}

module.exports = { isolate, quarantineRole };
