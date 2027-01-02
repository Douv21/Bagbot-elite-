/** Appui long sur une photo protégée, puis Applications : qui l'a ouverte. Le menu n'apparaît que pour le staff. */
const { ContextMenuCommandBuilder, ApplicationCommandType, PermissionFlagsBits } = require('discord.js');
const { getFeature } = require('../../utils/features/config');
const { canManage } = require('../../utils/features/common');

module.exports = {
  data: new ContextMenuCommandBuilder().setName('Qui a vu cette photo').setType(ApplicationCommandType.Message).setDMPermission(false).setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
  async execute(interaction) {
    const say = content => interaction.reply({ content, ephemeral: true, allowedMentions: { parse: [] } });
    if (!canManage(interaction.member, getFeature(interaction.guildId, 'photos'))) return say('❌ Cette liste est réservée au staff.');
    return say(require('../../utils/features/photos').viewsText(interaction.targetId) || 'Ce message n\'est pas une photo protégée.');
  }
};
