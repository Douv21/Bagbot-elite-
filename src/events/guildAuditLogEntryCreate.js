const { sendLog } = require('../utils/helpers');
const { describeEntry } = require('../utils/auditEntryLog');

module.exports = {
  name: 'guildAuditLogEntryCreate',
  async execute(entry, guild, client) {
    require('../utils/features/moderation').onAudit(entry, guild, client.user.id).catch(error => console.error('[Contrôle] Dossier :', error.message));
    try {
      const log = describeEntry(entry, guild, client.user.id);
      if (log) sendLog(guild, log.category, log.embed, { channelId: log.channelId });
    } catch (error) {
      console.error('[Logs] Journal d\'audit :', error.message);
    }
  }
};
