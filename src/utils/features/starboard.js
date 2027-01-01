/** Pépites : un message qui reçoit assez de réactions est repris dans un salon dédié. */
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits, ChannelType } = require('discord.js');
const { db } = require('../../database/db');
const { getFeature } = require('./config');
const { unknownMessage } = require('./common');

db.prepare(`CREATE TABLE IF NOT EXISTS starboard_posts (
  message_id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, post_channel_id TEXT NOT NULL, post_id TEXT NOT NULL, stars INTEGER NOT NULL)`).run();

// Salons d'écoute : ce qui s'y dit n'a pas à être repris ailleurs, même s'ils sont ouverts à tous
const LISTENING = /refuge|safe|confid|confess|d[ée]fouloir/i;
const emojiMatches = (emoji, wanted) => {
  const custom = wanted.match(/:(\d{17,20})>$/);
  return custom ? emoji.id === custom[1] : !emoji.id && emoji.name.replace(/\uFE0F/g, '') === wanted.replace(/\uFE0F/g, '');
};

/** Ne reprend que ce que voient déjà tous ceux qui voient le salon des pépites. */
function canRepost(source, target, config) {
  if (!source || !target || source.type === ChannelType.PrivateThread) return false;
  const base = source.isThread?.() ? source.parent : source;
  if (!base || base.id === target.id || (base.nsfw && !target.nsfw)) return false;
  if (config.excluded_channels.includes(base.id) || config.excluded_channels.includes(source.id) || config.excluded_channels.includes(base.parentId)) return false;
  if (LISTENING.test(base.name) || LISTENING.test(source.name)) return false;
  if (db.prepare('SELECT 1 FROM confessions WHERE guild_id = ? AND channel_id = ?').get(target.guild.id, base.id)) return false;
  return [...target.guild.roles.cache.values()].every(role => {
    if (role.managed || (role.members.size && role.members.every(m => m.user.bot))) return true;
    return !target.permissionsFor(role)?.has(PermissionFlagsBits.ViewChannel) || base.permissionsFor(role)?.has(PermissionFlagsBits.ViewChannel);
  });
}

function render(message, stars, config) {
  const embed = new EmbedBuilder().setColor(config.color).setTimestamp(message.createdAt)
    .setAuthor({ name: message.member?.displayName || message.author.username, iconURL: message.author.displayAvatarURL?.() })
    .setFooter({ text: `#${message.channel.name}`.slice(0, 200) });
  if (message.content) embed.setDescription(message.content.slice(0, 3500));
  const files = [...message.attachments.values()].filter(f => !f.spoiler);
  const image = files.find(f => f.contentType?.startsWith('image/'))?.url || message.embeds.map(e => e.image?.url || e.thumbnail?.url).find(Boolean);
  if (image) embed.setImage(image);
  const other = files.filter(f => !f.contentType?.startsWith('image/'));
  if (other.length) embed.addFields({ name: 'Fichier', value: other.slice(0, 3).map(f => f.name).join(', ').slice(0, 500) });
  return {
    content: `${config.emoji} **${stars}**`, embeds: [embed], allowedMentions: { parse: [] },
    components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Voir le message').setURL(message.url))]
  };
}

async function countStars(reaction, message, config) {
  const users = await reaction.users.fetch({ limit: 100 });
  return users.filter(u => !u.bot && (config.self_star || u.id !== message.author.id)).size;
}

// Un seul traitement à la fois par message : deux réactions simultanées ne créent pas deux copies
const queues = new Map();
function enqueue(id, task) {
  const next = (queues.get(id) || Promise.resolve()).then(task).catch(error => console.error('[Pépites]', error.message)).finally(() => { if (queues.get(id) === next) queues.delete(id); });
  queues.set(id, next);
  return next;
}

async function onReaction(reaction) {
  const guild = reaction.message.guild;
  if (!guild) return;
  const config = getFeature(guild.id, 'starboard');
  if (!config.enabled || !config.channel_id || !emojiMatches(reaction.emoji, config.emoji)) return;
  return enqueue(reaction.message.id, async () => {
    const message = reaction.message.partial ? await reaction.message.fetch() : reaction.message;
    if (!message.author || message.author.bot || message.system) return;
    const target = guild.channels.cache.get(config.channel_id);
    const post = db.prepare('SELECT * FROM starboard_posts WHERE message_id = ?').get(message.id);
    if (!post && !canRepost(message.channel, target, config)) return;
    const stars = await countStars(reaction, message, config);
    if (!post) {
      if (stars < config.threshold) return;
      const sent = await target.send(render(message, stars, config));
      db.prepare('INSERT INTO starboard_posts VALUES (?, ?, ?, ?, ?, ?)').run(message.id, guild.id, message.channel.id, target.id, sent.id, stars);
      return;
    }
    if (stars === post.stars) return;
    const board = guild.channels.cache.get(post.post_channel_id);
    try {
      await board?.messages.edit(post.post_id, render(message, stars, config));
      db.prepare('UPDATE starboard_posts SET stars = ? WHERE message_id = ?').run(stars, message.id);
    } catch (error) {
      if (!unknownMessage(error)) throw error; // copie retirée par le staff : elle ne revient pas
    }
  });
}

/** Le message d'origine est supprimé : sa copie l'est aussi. */
function onDelete(message) {
  const post = db.prepare('SELECT * FROM starboard_posts WHERE message_id = ?').get(message.id);
  if (!post) return;
  return enqueue(message.id, async () => {
    await message.client.channels.cache.get(post.post_channel_id)?.messages.delete(post.post_id).catch(error => { if (!unknownMessage(error)) throw error; });
    db.prepare('DELETE FROM starboard_posts WHERE message_id = ?').run(message.id);
  });
}

module.exports = { canRepost, onReaction, onDelete, emojiMatches };
