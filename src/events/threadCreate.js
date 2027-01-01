const { EmbedBuilder } = require('discord.js');
const { sendLog } = require('../utils/helpers');

module.exports = {
  name: 'threadCreate',
  async execute(thread, newlyCreated) {
    if (newlyCreated && thread.guild) require('../utils/forums').onThreadCreate(thread).catch(error => console.error('[Forums] Nouveau post :', error.message));
    // Le bot ouvre lui-même beaucoup de fils (fils automatiques) : seuls ceux des membres sont notés
    if (!newlyCreated || !thread.guild || thread.ownerId === thread.client.user.id) return;
    sendLog(thread.guild, 'threads', new EmbedBuilder().setTitle('🧵 Fil Créé')
      .setDescription(`**Fil :** <#${thread.id}> (\`${thread.name}\`)\n**Salon :** <#${thread.parentId}>\n**Créé par :** <@${thread.ownerId}>`)
      .setColor('#2ECC71').setTimestamp(), { channelId: thread.parentId });
  }
};
