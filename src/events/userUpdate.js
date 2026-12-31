const { EmbedBuilder } = require('discord.js');
const { sendLog } = require('../utils/helpers');

module.exports = {
  name: 'userUpdate',
  async execute(oldUser, newUser, client) {
    if (newUser.bot || oldUser.partial) return;
    const changes = [];
    if (oldUser.username !== newUser.username) changes.push(`**Nom d'utilisateur :** \`${oldUser.username}\` ➡️ \`${newUser.username}\``);
    if (oldUser.globalName !== newUser.globalName) changes.push(`**Nom affiché :** \`${oldUser.globalName || 'Aucun'}\` ➡️ \`${newUser.globalName || 'Aucun'}\``);
    if (!changes.length) return;
    for (const guild of client.guilds.cache.values()) {
      if (!guild.members.cache.has(newUser.id)) continue;
      sendLog(guild, 'pseudo', new EmbedBuilder().setTitle('✍️ Nom de Compte Modifié').setDescription(`**Membre :** <@${newUser.id}>\n${changes.join('\n')}`).setColor('#3498DB').setTimestamp());
    }
  }
};
