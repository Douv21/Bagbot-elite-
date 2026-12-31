const { EmbedBuilder, AuditLogEvent } = require('discord.js');
const { sendLog } = require('../utils/helpers');

module.exports = {
  name: 'threadDelete',
  async execute(thread) {
    if (!thread.guild) return;
    let by = '';
    try {
      const logs = await thread.guild.fetchAuditLogs({ limit: 5, type: AuditLogEvent.ThreadDelete });
      const entry = logs.entries.find(e => e.targetId === thread.id);
      if (entry) by = `\n**Supprimé par :** <@${entry.executorId}>`;
    } catch (_) { /* journal d'audit indisponible */ }
    sendLog(thread.guild, 'threads', new EmbedBuilder().setTitle('🗑️ Fil Supprimé')
      .setDescription(`**Fil :** \`${thread.name}\`\n**Salon :** <#${thread.parentId}>${thread.ownerId ? `\n**Créé par :** <@${thread.ownerId}>` : ''}${by}`)
      .setColor('#E74C3C').setTimestamp(), { channelId: thread.parentId });
  }
};
