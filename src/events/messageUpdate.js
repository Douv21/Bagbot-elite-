const { EmbedBuilder } = require('discord.js');
const { sendLog } = require('../utils/helpers');

module.exports = {
  name: 'messageUpdate',
  async execute(oldMessage, newMessage, client) {
    const guild = newMessage.guild || oldMessage.guild;
    if (!guild) return;

    // Message ancien (pas en cache) : l'auteur et le texte d'avant sont inconnus, rien d'utile à journaliser
    if (oldMessage.partial || oldMessage.content == null) return;

    const author = newMessage.author || oldMessage.author;
    // Messages des bots (actions, GIF, classements mis à jour…) et webhooks : jamais journalisés
    if (!author || author.bot || newMessage.webhookId || newMessage.interaction || newMessage.interactionMetadata) return;

    const before = String(oldMessage.content || '').trim();
    const after = String(newMessage.content || '').trim();
    // Seuls les embeds ou pièces jointes ont changé (aperçu de lien, GIF…) : pas une vraie modification
    if (before === after) return;

    const logEmbed = new EmbedBuilder()
      .setTitle('✏️ Message Modifié')
      .setDescription(`**Auteur :** <@${author.id}> (${author.tag})\n**Salon :** <#${newMessage.channel.id}>\n**Lien :** [voir le message](${newMessage.url})\n\n**Avant :**\n${(before || '*Vide*').slice(0, 1800)}\n\n**Après :**\n${(after || '*Vide*').slice(0, 1800)}`)
      .setColor('#FFFF00')
      .setTimestamp();

    sendLog(guild, 'messageUpdate', logEmbed, { isBot: false, channelId: newMessage.channel.id });
  }
};
