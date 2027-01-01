const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { calm, calmEnd } = require('../../utils/features/moderation');

module.exports = {
  data: new SlashCommandBuilder().setName('calme').setDescription('Apaiser ce salon : mode lent et rappel au respect, pour un temps').setDMPermission(false).setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption(o => o.setName('minutes').setDescription('Durée en minutes (15 par défaut)').setMinValue(1).setMaxValue(1440))
    .addIntegerOption(o => o.setName('attente').setDescription('Secondes entre deux messages (30 par défaut)').setMinValue(5).setMaxValue(21600))
    .addStringOption(o => o.setName('message').setDescription('Message à afficher à la place du message habituel').setMaxLength(500))
    .addBooleanOption(o => o.setName('arreter').setDescription('Oui : rendre tout de suite son rythme normal au salon')),
  async execute(interaction) {
    await interaction.deferReply({ ephemeral: true });
    const { options, channel } = interaction;
    try {
      if (options.getBoolean('arreter')) { await calmEnd(channel); return interaction.editReply('🌤️ Le salon a retrouvé son rythme normal.'); }
      await calm(channel, { minutes: options.getInteger('minutes'), seconds: options.getInteger('attente'), message: options.getString('message') });
      return interaction.editReply('🧊 C\'est fait. Le salon reprendra son rythme tout seul, ou avec `/calme arreter:Oui`.');
    } catch (error) { return interaction.editReply(`❌ ${error.message}`); }
  }
};
