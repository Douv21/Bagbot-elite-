const { SlashCommandBuilder } = require('discord.js');
const { fileEmbed, isStaff, settings } = require('../../utils/features/moderation');

module.exports = {
  data: new SlashCommandBuilder().setName('dossier').setDescription('Voir ton dossier, ou celui d\'un membre (staff) : avertissements, exclusions, bans').setDMPermission(false)
    .addUserOption(o => o.setName('membre').setDescription('Réservé au staff. Sans membre : ton propre dossier')),
  async execute(interaction) {
    const user = interaction.options.getUser('membre') || interaction.user, staff = isStaff(interaction.member);
    if (user.id !== interaction.user.id && !staff) return interaction.reply({ content: '❌ Tu peux seulement voir ton propre dossier.', ephemeral: true });
    const note = staff && !settings(interaction.guildId).enabled ? 'ℹ️ Le contrôle du serveur est éteint dans le dashboard : seuls les avertissements sont enregistrés.' : undefined;
    return interaction.reply({ content: note, embeds: [fileEmbed(interaction.guild, user, { forStaff: staff && user.id !== interaction.user.id })], ephemeral: true });
  }
};
