const { ContextMenuCommandBuilder, ApplicationCommandType } = require('discord.js');
const { startReport } = require('../../utils/features/moderation');

module.exports = {
  data: new ContextMenuCommandBuilder().setName('Signaler ce message').setType(ApplicationCommandType.Message).setDMPermission(false),
  execute: interaction => startReport(interaction, { user: interaction.targetMessage.author, message: interaction.targetMessage })
};
