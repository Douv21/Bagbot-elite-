const { EmbedBuilder, AuditLogEvent } = require('discord.js');
const { sendLog } = require('../utils/helpers');

module.exports = {
  name: 'messageDelete',
  async execute(message, client) {
    if (!message.guild) return;

    // Confession ou réponse anonyme publiée par le bot : log dédié avec le salon et l'auteur (confidentiel staff)
    const { getConfessionMessage } = require('../utils/confessionHandler');
    const conf = getConfessionMessage(message.id);
    if (conf) {
      let deletedBy = '';
      try {
        const logs = await message.guild.fetchAuditLogs({ limit: 5, type: AuditLogEvent.MessageDelete });
        const entry = logs.entries.find(e => e.target?.id === client.user.id && e.extra?.channel?.id === conf.channel_id && Date.now() - e.createdTimestamp < 15000);
        if (entry) deletedBy = `\n**Supprimé par :** <@${entry.executor.id}> (${entry.executor.tag})`;
      } catch (_) { /* pas la permission de lire le journal d'audit */ }
      const label = conf.kind === 'reply' ? 'Réponse anonyme supprimée' : 'Confession supprimée';
      const embed = new EmbedBuilder()
        .setTitle(`🗑️ ${label}`)
        .setDescription(`**Auteur (secret) :** <@${conf.user_id}> (${conf.user_tag || conf.user_id})\n**Salon :** <#${conf.channel_id}>${deletedBy}\n**Publiée :** <t:${Math.floor((conf.created_at || Date.now()) / 1000)}:f>\n\n**Texte :**\n${(conf.content || '*Indisponible*').slice(0, 3500)}`)
        .setColor('#8E44AD')
        .setTimestamp();
      sendLog(message.guild, 'confession', embed);
      return;
    }

    const authorTag = message.author ? message.author.tag : 'Inconnu';
    const authorMention = message.author ? `<@${message.author.id}>` : 'Inconnu';
    const isBot = message.author ? message.author.bot : false;

    let deleteDetails = '';
    if (message.author) {
      try {
        const fetchedLogs = await message.guild.fetchAuditLogs({
          limit: 1,
          type: AuditLogEvent.MessageDelete,
        });
        const deleteLog = fetchedLogs.entries.first();
        if (deleteLog) {
          const targetMatches = deleteLog.target && deleteLog.target.id === message.author.id;
          const channelMatches = deleteLog.extra.channel.id === message.channel.id;
          const isRecent = Date.now() - deleteLog.createdTimestamp < 5000;
          if (targetMatches && channelMatches && isRecent) {
            deleteDetails = `\n**Supprimé par :** <@${deleteLog.executor.id}> (${deleteLog.executor.tag})`;
          }
        }
      } catch (e) {
        console.error(e);
      }
    }

    const logEmbed = new EmbedBuilder()
      .setTitle('🗑️ Message Supprimé')
      .setDescription(`**Auteur :** ${authorMention} (${authorTag})\n**Salon :** <#${message.channelId || message.channel?.id}>${deleteDetails}\n**Message :**\n${message.content || '*Contenu indisponible (Embed ou Fichier)*'}`)
      .setColor('#FF0000')
      .setTimestamp();

    sendLog(message.guild, 'messageDelete', logEmbed, { isBot, channelId: message.channelId || message.channel?.id });
  }
};
