const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { sendLog } = require('../../utils/helpers');
const moderation = require('../../utils/features/moderation');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('timeout')
    .setDescription('Exclure temporairement (timeout) un membre')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(option => option.setName('cible').setDescription('Le membre à exclure temporairement').setRequired(true))
    .addIntegerOption(option => option.setName('duree').setDescription('Durée en minutes (28 jours maximum)').setRequired(true).setMinValue(1).setMaxValue(40320))
    .addStringOption(option => option.setName('raison').setDescription('Raison du timeout').setRequired(false)),
  async execute(interaction) {
    const target = interaction.options.getMember('cible');
    const duration = interaction.options.getInteger('duree');
    const reason = interaction.options.getString('raison') || 'Aucune raison fournie';

    if (!target) {
      return interaction.reply({ content: 'Utilisateur introuvable.', ephemeral: true });
    }

    if (!target.moderatable) {
      return interaction.reply({ content: 'Je ne peux pas exclure temporairement ce membre (rôle supérieur ou permissions manquantes).', ephemeral: true });
    }

    // timeout() prend des millisecondes. duration * 60 * 1000
    const problem = moderation.targetProblem(interaction.guild, interaction.member, target, target.id);
    if (problem) return interaction.reply({ content: `❌ ${problem}`, ephemeral: true });
    await interaction.deferReply();
    try {
      await moderation.sanction(interaction.guild, target.user, { type: 'timeout', reason, moderatorId: interaction.user.id, minutes: duration }, () => target.timeout(duration * 60 * 1000, reason));
    } catch (error) {
      return interaction.editReply({ content: `❌ Discord a refusé : ${error.message}` });
    }

    const embed = new EmbedBuilder()
      .setTitle('⏱️ Exclusion Temporaire (Timeout)')
      .setDescription(`**Membre restreint :** ${target.user.tag} (<@${target.id}>)\n**Modérateur :** <@${interaction.user.id}>\n**Durée :** ${duration} minute(s)\n**Raison :** ${reason}`)
      .setColor('#FFA500')
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });

    // Envoyer aux logs
    sendLog(interaction.guild, 'moderation', embed);
  }
};
