const { SlashCommandBuilder } = require('discord.js');
const { control } = require('../../utils/features/voice');

module.exports = {
  data: new SlashCommandBuilder().setName('vocal').setDescription('Régler ton vocal à la demande').setDMPermission(false)
    .addSubcommand(s => s.setName('nom').setDescription('Changer le nom').addStringOption(o => o.setName('nom').setDescription('Nouveau nom').setRequired(true).setMaxLength(100)))
    .addSubcommand(s => s.setName('limite').setDescription('Choisir le nombre de places').addIntegerOption(o => o.setName('places').setDescription('0 pour illimité').setRequired(true).setMinValue(0).setMaxValue(99)))
    .addSubcommand(s => s.setName('verrouiller').setDescription('Ne plus laisser entrer de nouvelles personnes'))
    .addSubcommand(s => s.setName('ouvrir').setDescription('Laisser de nouveau entrer tout le monde'))
    .addSubcommand(s => s.setName('reprendre').setDescription('Devenir responsable du vocal si son propriétaire est parti')),
  async execute(interaction) {
    await interaction.deferReply({ ephemeral: true });
    try {
      const text = await control(interaction.member, interaction.options.getSubcommand(), interaction.options.getString('nom') ?? interaction.options.getInteger('places'));
      return interaction.editReply({ content: text, allowedMentions: { parse: [] } });
    } catch (error) { return interaction.editReply(`❌ ${error.message}`); }
  }
};
