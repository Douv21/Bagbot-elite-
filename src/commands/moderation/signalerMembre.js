const { ContextMenuCommandBuilder, ApplicationCommandType } = require('discord.js');
const { startReport } = require('../../utils/features/moderation');

module.exports = {
  data: new ContextMenuCommandBuilder().setName('Signaler ce membre').setType(ApplicationCommandType.User).setDMPermission(false),
  execute: interaction => startReport(interaction, { user: interaction.targetUser })
};
