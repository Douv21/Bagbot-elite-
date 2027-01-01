/** Concours : participation par bouton, tirage au sort automatique, nouveau tirage possible. */
const crypto = require('crypto');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { db } = require('../../database/db');
const { getFeature } = require('./config');
const { parseDuration, sendableChannel, rolePing, stamp, unknownMessage } = require('./common');

db.prepare(`CREATE TABLE IF NOT EXISTS giveaways (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, message_id TEXT, prize TEXT NOT NULL, winners INTEGER NOT NULL,
  ends_at INTEGER NOT NULL, host_id TEXT, required_role_id TEXT, status TEXT NOT NULL DEFAULT 'open', winner_ids TEXT NOT NULL DEFAULT '[]')`).run();
db.prepare(`CREATE TABLE IF NOT EXISTS giveaway_entries (
  giveaway_id INTEGER NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (giveaway_id, user_id))`).run();

const get = (guildId, id) => db.prepare('SELECT * FROM giveaways WHERE id = ? AND guild_id = ?').get(Number(id), guildId);
const count = id => db.prepare('SELECT COUNT(*) AS n FROM giveaway_entries WHERE giveaway_id = ?').get(id).n;
const winnersOf = g => { try { return JSON.parse(g.winner_ids); } catch (_) { return []; } };

function render(g, config) {
  const n = count(g.id), won = winnersOf(g), open = g.status === 'open';
  const lines = [open ? `Fin ${stamp(g.ends_at)} (${stamp(g.ends_at, 'f')})` : g.status === 'cancelled' ? '**Concours annulé**' : `Terminé ${stamp(g.ends_at)}`,
    `Gagnant${g.winners > 1 ? 's' : ''} : ${open ? g.winners : won.length ? won.map(id => `<@${id}>`).join(', ') : '—'}`];
  if (g.required_role_id) lines.push(`Réservé au rôle <@&${g.required_role_id}>`);
  if (g.host_id) lines.push(`Organisé par <@${g.host_id}>`);
  return {
    embeds: [new EmbedBuilder().setTitle(`🎁 ${g.prize}`.slice(0, 256)).setDescription(lines.join('\n')).setColor(open ? config.color : '#7F8C8D').setFooter({ text: `Concours n° ${g.id} · ${n} participant${n > 1 ? 's' : ''}` })],
    components: open ? [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`fx_gw:${g.id}`).setLabel('Participer').setEmoji('🎉').setStyle(ButtonStyle.Success))] : []
  };
}

async function create(guild, { channelId, prize, duration, winners = 1, requiredRoleId = null, hostId = null }) {
  const config = getFeature(guild.id, 'giveaways');
  if (!config.enabled) throw new Error('Les concours sont désactivés dans le dashboard.');
  prize = String(prize || '').trim();
  if (!prize || prize.length > 200) throw new Error('Indiquez un lot de 200 caractères maximum.');
  winners = Number(winners);
  if (!Number.isInteger(winners) || winners < 1 || winners > 20) throw new Error('Entre 1 et 20 gagnants.');
  const endsAt = Date.now() + parseDuration(duration);
  const channel = sendableChannel(guild, channelId || config.channel_id);
  if (requiredRoleId && (requiredRoleId === guild.id || !guild.roles.cache.has(requiredRoleId))) throw new Error('Rôle demandé introuvable.');
  if (db.prepare("SELECT COUNT(*) AS n FROM giveaways WHERE guild_id = ? AND status = 'open'").get(guild.id).n >= 10) throw new Error('10 concours sont déjà en cours.');
  const id = Number(db.prepare('INSERT INTO giveaways (guild_id, channel_id, prize, winners, ends_at, host_id, required_role_id) VALUES (?, ?, ?, ?, ?, ?, ?)').run(guild.id, channel.id, prize, winners, endsAt, hostId, requiredRoleId).lastInsertRowid);
  try {
    const message = await channel.send({ ...render(get(guild.id, id), config), ...rolePing(guild, config.role_id) });
    db.prepare('UPDATE giveaways SET message_id = ? WHERE id = ?').run(message.id, id);
    return { id, channel };
  } catch (error) {
    db.prepare('DELETE FROM giveaways WHERE id = ?').run(id);
    throw error;
  }
}

async function onButton(interaction) {
  const g = get(interaction.guildId, interaction.customId.split(':')[1]);
  const reply = content => interaction.reply({ content, ephemeral: true });
  if (!g || g.status !== 'open' || g.ends_at <= Date.now()) return reply('Ce concours est terminé.');
  if (g.required_role_id && !interaction.member.roles.cache.has(g.required_role_id)) return reply(`Ce concours est réservé au rôle <@&${g.required_role_id}>.`);
  const removed = db.prepare('DELETE FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?').run(g.id, interaction.user.id).changes > 0;
  if (!removed) db.prepare('INSERT INTO giveaway_entries VALUES (?, ?)').run(g.id, interaction.user.id);
  await interaction.update(render(g, getFeature(interaction.guildId, 'giveaways')));
  return interaction.followUp({ content: removed ? 'Tu ne participes plus à ce concours.' : '🎉 Tu participes ! Clique encore pour te retirer.', ephemeral: true });
}

async function pickWinners(guild, g, amount, except = []) {
  const pool = db.prepare('SELECT user_id FROM giveaway_entries WHERE giveaway_id = ?').all(g.id).map(r => r.user_id).filter(id => !except.includes(id));
  const chosen = [];
  while (pool.length && chosen.length < amount) {
    const [id] = pool.splice(crypto.randomInt(pool.length), 1);
    // Parti du serveur, ou rôle perdu entre-temps : on tire quelqu'un d'autre
    const member = await guild.members.fetch(id).catch(error => { if (error.code === 10007 || error.code === 10013) return null; throw error; });
    if (member && (!g.required_role_id || member.roles.cache.has(g.required_role_id))) chosen.push(id);
  }
  return chosen;
}

const announce = (channel, g, ids, again) => channel.send({
  content: ids.length ? `🎉 ${again ? 'Nouveau tirage ! ' : ''}Félicitations ${ids.map(id => `<@${id}>`).join(', ')} : tu gagnes **${g.prize}** !`.replace('tu gagnes', ids.length > 1 ? 'vous gagnez' : 'tu gagnes') : `Aucun participant pour **${g.prize}** : pas de gagnant.`,
  allowedMentions: { users: ids }, ...(g.message_id ? { reply: { messageReference: g.message_id, failIfNotExists: false } } : {})
});

const drawing = new Set();
async function finish(guild, id) {
  const g = get(guild.id, id);
  if (!g || g.status !== 'open') throw new Error('Ce concours n\'est pas en cours.');
  if (drawing.has(g.id)) return null;
  drawing.add(g.id);
  try {
    const channel = guild.channels.cache.get(g.channel_id);
    if (!channel) { db.prepare("UPDATE giveaways SET status = 'cancelled' WHERE id = ?").run(g.id); return []; }
    const ids = await pickWinners(guild, g, g.winners);
    db.prepare("UPDATE giveaways SET status = 'ended', winner_ids = ?, ends_at = ? WHERE id = ?").run(JSON.stringify(ids), Math.min(Date.now(), g.ends_at), g.id);
    await refresh(guild, g.id);
    await announce(channel, g, ids, false);
    return ids;
  } finally { drawing.delete(g.id); }
}
async function reroll(guild, id) {
  const g = get(guild.id, id);
  if (!g || g.status !== 'ended') throw new Error('Seul un concours terminé peut être retiré au sort.');
  const channel = sendableChannel(guild, g.channel_id);
  const old = winnersOf(g), ids = await pickWinners(guild, g, 1, old);
  if (!ids.length) throw new Error('Il ne reste personne à tirer au sort.');
  db.prepare('UPDATE giveaways SET winner_ids = ? WHERE id = ?').run(JSON.stringify([...old, ...ids]), g.id);
  await announce(channel, g, ids, true);
  return ids;
}
async function cancel(guild, id) {
  const g = get(guild.id, id);
  if (!g || g.status !== 'open') throw new Error('Ce concours n\'est pas en cours.');
  db.prepare("UPDATE giveaways SET status = 'cancelled', ends_at = ? WHERE id = ?").run(Date.now(), g.id);
  await refresh(guild, g.id);
}
async function refresh(guild, id) {
  const g = get(guild.id, id);
  await guild.channels.cache.get(g.channel_id)?.messages.edit(g.message_id, render(g, getFeature(guild.id, 'giveaways'))).catch(error => { if (!unknownMessage(error)) console.error('[Concours] Mise à jour :', error.message); });
}

async function tick(client) {
  for (const g of db.prepare("SELECT * FROM giveaways WHERE status = 'open' AND ends_at <= ?").all(Date.now())) {
    const guild = client.guilds.cache.get(g.guild_id);
    if (guild) await finish(guild, g.id).catch(error => console.error('[Concours] Tirage :', error.message));
  }
}

const list = guildId => db.prepare("SELECT * FROM giveaways WHERE guild_id = ? ORDER BY status = 'open' DESC, id DESC LIMIT 15").all(guildId)
  .map(g => ({ id: g.id, prize: g.prize, status: g.status, winners: g.winners, ends_at: g.ends_at, channel_id: g.channel_id, entries: count(g.id), winner_ids: winnersOf(g) }));

module.exports = { create, onButton, finish, reroll, cancel, tick, list };
