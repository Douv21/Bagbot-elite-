const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('dashboard')
    .setDescription('Affiche le lien d\'accès au Dashboard premium de Bagbot Elite')
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .setDMPermission(false),
  async execute(interaction) {
    await interaction.deferReply({ ephemeral: true });

    const { getActivePublicUrl } = require('../../utils/helpers');
    const { createLoginLink } = require('../../utils/dashboardAuth');
    const loginUrl = createLoginLink(await getActivePublicUrl(), interaction.user);

    const embed = new EmbedBuilder()
      .setTitle('👑 Bagbot Elite - Dashboard')
      .setDescription('Cliquez sur le bouton ci-dessous pour accéder au panel de configuration premium de votre bot.')
      .setColor('#5865F2')
      .addFields(
        { name: '🔐 Connexion', value: 'Ce bouton vous connecte directement. Il est personnel, ne marche qu\'une fois et expire dans 10 minutes : ne le partagez pas.' }
      )
      .setThumbnail(interaction.guild.iconURL({ dynamic: true }) || 'https://cdn.discordapp.com/embed/avatars/0.png')
      .setTimestamp();

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel('Accéder au Dashboard')
        .setStyle(ButtonStyle.Link)
        .setURL(loginUrl)
    );

    return interaction.editReply({ embeds: [embed], components: [row] });
  }
};
