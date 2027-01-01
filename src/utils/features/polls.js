/** Sondages rapides : vote par boutons et résultats en direct. */
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { db } = require('../../database/db');
const { getFeature } = require('./config');
const { parseDuration, sendableChannel, stamp, unknownMessage } = require('./common');

db.prepare(`CREATE TABLE IF NOT EXISTS quick_polls (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, message_id TEXT, question TEXT NOT NULL, options_json TEXT NOT NULL,
  multiple INTEGER NOT NULL DEFAULT 0, anonymous INTEGER NOT NULL DEFAULT 1, ends_at INTEGER, author_id TEXT, status TEXT NOT NULL DEFAULT 'open')`).run();
db.prepare(`CREATE TABLE IF NOT EXISTS quick_poll_votes (
  poll_id INTEGER NOT NULL, user_id TEXT NOT NULL, choice INTEGER NOT NULL, PRIMARY KEY (poll_id, user_id, choice))`).run();

const MARKS = ['🇦', '🇧', '🇨', '🇩', '🇪', '🇫', '🇬', '🇭', '🇮', '🇯'];
const get = (guildId, id) => db.prepare('SELECT * FROM quick_polls WHERE id = ? AND guild_id = ?').get(Number(id), guildId);
const results = poll => {
  const votes = db.prepare('SELECT choice, COUNT(*) AS n FROM quick_poll_votes WHERE poll_id = ? GROUP BY choice').all(poll.id);
  return { counts: JSON.parse(poll.options_json).map((_, i) => votes.find(v => v.choice === i)?.n || 0), voters: db.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM quick_poll_votes WHERE poll_id = ?').get(poll.id).n };
};
const bar = share => '█'.repeat(Math.round(share * 12)).padEnd(12, '░');

function render(poll, config) {
  const options = JSON.parse(poll.options_json), { counts, voters } = results(poll), open = poll.status === 'open';
  const best = Math.max(...counts);
  const lines = options.map((o, i) => {
    const share = voters ? counts[i] / voters : 0;
    return `${MARKS[i]} **${o}**${!open && best && counts[i] === best ? ' 🏆' : ''}\n\`${bar(share)}\` ${Math.round(share * 100)} % · ${counts[i]} vote${counts[i] > 1 ? 's' : ''}`;
  });
  const info = [poll.multiple ? 'Plusieurs réponses possibles' : 'Une seule réponse', poll.anonymous ? 'Vote anonyme' : 'Votes visibles'];
  if (open && poll.ends_at) info.push(`Fin ${stamp(poll.ends_at)}`);
  if (!open) info.push('**Sondage terminé**');
  const buttons = options.map((_, i) => new ButtonBuilder().setCustomId(`fx_poll:${poll.id}:${i}`).setEmoji(MARKS[i]).setStyle(ButtonStyle.Secondary));
  if (!poll.anonymous) buttons.push(new ButtonBuilder().setCustomId(`fx_poll:${poll.id}:qui`).setLabel('Voir les votes').setStyle(ButtonStyle.Primary));
  const rows = [];
  const shown = open ? buttons : poll.anonymous ? [] : buttons.slice(-1);
  for (let i = 0; i < shown.length; i += 5) rows.push(new ActionRowBuilder().addComponents(shown.slice(i, i + 5)));
  return {
    embeds: [new EmbedBuilder().setTitle(`📊 ${poll.question}`.slice(0, 256)).setDescription(`${lines.join('\n\n')}\n\n${info.join(' · ')}`).setColor(open ? config.color : '#7F8C8D').setFooter({ text: `Sondage n° ${poll.id} · ${voters} votant${voters > 1 ? 's' : ''}` })],
    components: rows, allowedMentions: { parse: [] }
  };
}

async function create(guild, { channelId, question, options, duration = null, multiple = false, anonymous = true, authorId = null }) {
  const config = getFeature(guild.id, 'polls');
  if (!config.enabled) throw new Error('Les sondages sont désactivés dans le dashboard.');
  question = String(question || '').trim();
  if (!question || question.length > 200) throw new Error('Indiquez une question de 200 caractères maximum.');
  const choices = [...new Set((options || []).map(o => String(o || '').trim()).filter(Boolean))];
  if (choices.length < 2 || choices.length > 10) throw new Error('Entre 2 et 10 réponses différentes.');
  if (choices.some(c => c.length > 100)) throw new Error('Une réponse fait 100 caractères maximum.');
  const endsAt = duration ? Date.now() + parseDuration(duration) : null;
  const channel = sendableChannel(guild, channelId);
  const id = Number(db.prepare('INSERT INTO quick_polls (guild_id, channel_id, question, options_json, multiple, anonymous, ends_at, author_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(guild.id, channel.id, question, JSON.stringify(choices), multiple ? 1 : 0, anonymous ? 1 : 0, endsAt, authorId).lastInsertRowid);
  try {
    const message = await channel.send(render(get(guild.id, id), config));
    db.prepare('UPDATE quick_polls SET message_id = ? WHERE id = ?').run(message.id, id);
    return { id, channel };
  } catch (error) {
    db.prepare('DELETE FROM quick_polls WHERE id = ?').run(id);
    throw error;
  }
}

async function onButton(interaction) {
  const [, id, action] = interaction.customId.split(':');
  const poll = get(interaction.guildId, id);
  const reply = content => interaction.reply({ content, ephemeral: true, allowedMentions: { parse: [] } });
  if (!poll) return reply('Ce sondage n\'existe plus.');
  const options = JSON.parse(poll.options_json);
  if (action === 'qui') {
    if (poll.anonymous) return reply('Ce sondage est anonyme.');
    const votes = db.prepare('SELECT * FROM quick_poll_votes WHERE poll_id = ?').all(poll.id);
    return reply(options.map((o, i) => {
      const who = votes.filter(v => v.choice === i).map(v => `<@${v.user_id}>`);
      return `${MARKS[i]} **${o}** : ${who.slice(0, 20).join(', ') || '—'}${who.length > 20 ? ` et ${who.length - 20} autre(s)` : ''}`;
    }).join('\n').slice(0, 1900));
  }
  const choice = Number(action);
  if (poll.status !== 'open' || (poll.ends_at && poll.ends_at <= Date.now())) return reply('Ce sondage est terminé.');
  if (!Number.isInteger(choice) || !options[choice]) return reply('Réponse inconnue.');
  let removed = false;
  db.transaction(() => {
    removed = db.prepare('DELETE FROM quick_poll_votes WHERE poll_id = ? AND user_id = ? AND choice = ?').run(poll.id, interaction.user.id, choice).changes > 0;
    if (removed) return;
    if (!poll.multiple) db.prepare('DELETE FROM quick_poll_votes WHERE poll_id = ? AND user_id = ?').run(poll.id, interaction.user.id);
    db.prepare('INSERT INTO quick_poll_votes VALUES (?, ?, ?)').run(poll.id, interaction.user.id, choice);
  })();
  await interaction.update(render(poll, getFeature(interaction.guildId, 'polls')));
  return interaction.followUp({ content: removed ? 'Vote retiré.' : `✅ Vote enregistré : **${options[choice]}**. Clique encore pour le retirer.`, ephemeral: true, allowedMentions: { parse: [] } });
}

async function finish(guild, id) {
  const poll = get(guild.id, id);
  if (!poll || poll.status !== 'open') throw new Error('Ce sondage n\'est pas en cours.');
  db.prepare("UPDATE quick_polls SET status = 'ended' WHERE id = ?").run(poll.id);
  await guild.channels.cache.get(poll.channel_id)?.messages.edit(poll.message_id, render(get(guild.id, id), getFeature(guild.id, 'polls'))).catch(error => { if (!unknownMessage(error)) console.error('[Sondages] Clôture :', error.message); });
}
async function tick(client) {
  for (const poll of db.prepare("SELECT * FROM quick_polls WHERE status = 'open' AND ends_at IS NOT NULL AND ends_at <= ?").all(Date.now())) {
    const guild = client.guilds.cache.get(poll.guild_id);
    if (guild) await finish(guild, poll.id).catch(error => console.error('[Sondages]', error.message));
  }
}
const list = guildId => db.prepare("SELECT * FROM quick_polls WHERE guild_id = ? ORDER BY status = 'open' DESC, id DESC LIMIT 15").all(guildId)
  .map(p => ({ id: p.id, question: p.question, status: p.status, ends_at: p.ends_at, channel_id: p.channel_id, options: JSON.parse(p.options_json), ...results(p) }));

module.exports = { create, onButton, finish, tick, list, get };
