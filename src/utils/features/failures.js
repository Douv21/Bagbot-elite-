/** Échecs des actions : une action peut rater, avec sa phrase et son GIF d'échec. Aucun gain dans ce cas. */
const fs = require('fs');
const path = require('path');
const { EmbedBuilder, AttachmentBuilder } = require('discord.js');
const { getActionGifs, getCustomActionMessage } = require('../../database/db');
const { getFeature } = require('./config');
const { FAILURES, SOLO } = require('../../data/actionFailures');

/** Nom sous lequel les GIFs et phrases d'échec sont rangés dans le dashboard ; « echec » seul vaut pour toutes les actions. */
const ALL = 'echec';
const keyOf = action => `${ALL}-${action}`;
const pick = list => list[Math.floor(Math.random() * list.length)];

/** Chance de rater, en %. */
function rateOf(config, action) {
  if (!config.enabled) return 0;
  return Object.hasOwn(config.per_action, action) ? config.per_action[action] : config.rate;
}

function phraseFor(guildId, action, author, target) {
  const { splitPhrases, render } = require('../phraseEngine');
  const { formatGenderMessage } = require('../genderHelper');
  const solo = author.id === target.id;
  for (const key of [keyOf(action), ALL]) {
    const own = splitPhrases(getCustomActionMessage(guildId, key)?.[solo ? 'self_message' : 'target_message']);
    // {a:…} avant {A:e} : mêmes repères que les phrases personnalisées des actions
    if (own.length) return render(formatGenderMessage(pick(own), author, target), author, target);
  }
  // « de Alice » → « d'Alice »
  return render(pick(solo || !FAILURES[action] ? SOLO : FAILURES[action][3]).replace(/\bde \{([AT])\}/g, (text, who) => (/^[aeiouyàâäéèêëîïôöùûü]/i.test((who === 'A' ? author : target).displayName || '') ? `d'{${who}}` : text)), author, target);
}

/** GIF de l'action, sinon GIF commun du dashboard, sinon celui fourni avec le bot. */
async function addGif(embed, files, guildId, action, client) {
  const { usableGifs, localGifEmbed, resolveGifUrl } = require('../gifResolver');
  for (const key of [keyOf(action), ALL]) {
    const url = (await usableGifs(getActionGifs(guildId, key), client))[0]?.gif_url;
    if (!url) continue;
    const image = url.startsWith('/') ? await localGifEmbed(url, files, null, AttachmentBuilder) : await resolveGifUrl(url);
    if (image) return embed.setImage(image);
  }
  const file = path.join(__dirname, '../../assets/echecs', `${action}.gif`);
  if (fs.existsSync(file)) { files.push(new AttachmentBuilder(file, { name: 'echec.gif' })); embed.setImage('attachment://echec.gif'); }
  return embed;
}

/** Tire au sort et publie l'échec. Renvoie null si l'action réussit, sinon { retry } : vrai si le membre peut réessayer sans attendre. */
async function attempt(interaction, random = Math.random) {
  // Les actions du propriétaire du serveur ne ratent jamais
  if (!interaction.guild || interaction.user.id === interaction.guild.ownerId) return null;
  const action = interaction.commandName, config = getFeature(interaction.guildId, 'failures');
  if (random() * 100 >= rateOf(config, action)) return null;
  await interaction.deferReply();
  let target = interaction.options.getUser('cible');
  if (!target || target.bot) target = await require('../actionRunner').resolveTarget(interaction);
  const author = interaction.member || interaction.user;
  const targetMember = await interaction.guild.members.fetch(target.id).catch(() => null) || target;
  const embed = new EmbedBuilder().setTitle('💥 Raté !').setDescription(phraseFor(interaction.guildId, action, author, targetMember)).setColor(0x95A5A6)
    .setAuthor({ name: author.displayName || interaction.user.username, iconURL: interaction.user.displayAvatarURL() })
    .setFooter({ text: `/${action} · Échec : aucun gain cette fois` }).setTimestamp();
  const files = [];
  await addGif(embed, files, interaction.guildId, action, interaction.client);
  const mention = await require('../actionPing').actionMention(interaction, target);
  const message = { ...(mention ? { content: mention } : {}), embeds: [embed], files, allowedMentions: mention ? await require('../actionPing').actionMentions(interaction, target) : { parse: [] } };
  // Comme une action réussie : message dans le salon pour que la cible soit prévenue, sinon réponse directe
  const sent = mention && interaction.channel ? await interaction.channel.send(message).catch(() => null) : null;
  if (sent) await interaction.deleteReply().catch(() => null);
  else await interaction.editReply(message);
  return { retry: !config.wait_after };
}

module.exports = { attempt, rateOf, phraseFor, keyOf, ALL };
