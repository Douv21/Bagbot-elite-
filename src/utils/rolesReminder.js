/** Message avec un bouton qui ouvre les menus personnels de /roles (pont MCP). */
const { ChannelType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { getRolesCommandPanels } = require('../database/db');

const BUTTON_ID = 'open_my_roles';

function validateReminder(guild, p) {
  const channel = guild.channels.cache.get(String(p.channelId || ''));
  if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) throw new Error('Salon texte introuvable.');
  for (const [key, max] of [['title', 200], ['description', 1200], ['buttonLabel', 60]]) if (typeof p[key] !== 'string' || !p[key].trim() || p[key].length > max) throw new Error(`Texte « ${key} » invalide.`);
  if (p.color !== undefined && !/^#[0-9a-f]{6}$/i.test(p.color)) throw new Error('Couleur invalide.');
  if (!getRolesCommandPanels(guild.id).length) throw new Error('La commande /roles n\'a aucun menu.');
  return channel;
}

const summarizeReminder = (guild, p) => {
  const channel = validateReminder(guild, p);
  return `Serveur : ${guild.name}\n• Publier un message dans #${channel.name}, sans mention\n• Titre : ${p.title}\n• Texte : ${p.description}\n• Bouton « ${p.buttonLabel} » : ouvre les menus de /roles, visibles seulement par la personne qui clique`;
};

async function publishReminder(guild, p) {
  const channel = validateReminder(guild, p);
  const message = await channel.send({
    embeds: [new EmbedBuilder().setTitle(p.title.trim()).setDescription(p.description.trim()).setColor(p.color || '#7F77DD')],
    components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(BUTTON_ID).setLabel(p.buttonLabel.trim()).setEmoji('🎭').setStyle(ButtonStyle.Primary))],
    allowedMentions: { parse: [] }
  });
  return { id: message.id, name: `Message publié dans ${channel.name}` };
}

module.exports = { BUTTON_ID, summarizeReminder, publishReminder };
