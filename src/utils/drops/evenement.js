const { PermissionsBitField } = require('discord.js');
const { getEventDropConfig } = require('../../database/db');
const { spawnEventDrop } = require('../../utils/eventDropManager');

module.exports = {
  name: 'dropevenement',


  description: "Lancer un drop d'événement spécial (Admin/Modo)",

  async execute(interaction) {
    const perms = interaction.memberPermissions || interaction.member?.permissions;
    const hasPerm = Boolean(
      perms?.has(PermissionsBitField.Flags.Administrator) ||
      perms?.has(PermissionsBitField.Flags.ModerateMembers) ||
      perms?.has(PermissionsBitField.Flags.ManageMessages)
    );

    if (!hasPerm) {
      return interaction.reply({
        content: '❌ Vous devez avoir la permission de modération ou gestion des messages pour lancer un drop d\'événement.',
        ephemeral: true
      });
    }

    const guildId = interaction.guild.id;
    const eventInput = interaction.options.getString('evenement', false);
    const qtyInput = interaction.options.getInteger('quantite', false);
    const targetChannel = interaction.options.getChannel('salon', false) || interaction.channel;
    const customNameInput = interaction.options.getString('nom_custom', false);
    const customEmojiInput = interaction.options.getString('emoji_custom', false);
    const durationInput = interaction.options.getInteger('duree', false);

    const baseConfig = getEventDropConfig(guildId);

    const runtimeConfig = {
      ...baseConfig,
      event_type: eventInput || baseConfig.event_type || 'bonbon',
      custom_name: customNameInput || baseConfig.custom_name || 'Objet Spécial',
      custom_emoji: customEmojiInput || baseConfig.custom_emoji || '✨',
      drop_duration_seconds: durationInput || baseConfig.drop_duration_seconds || 15
    };

    await interaction.deferReply({ ephemeral: true });

    const msg = await spawnEventDrop(targetChannel, runtimeConfig, qtyInput, interaction.member, durationInput);

    if (msg) {
      return interaction.editReply({
        content: `✅ **Drop d'événement envoyé avec succès dans <#${targetChannel.id}> !**`
      });
    } else {
      return interaction.editReply({
        content: `❌ Impossible d'envoyer le drop d'événement dans <#${targetChannel.id}>. Vérifiez les permissions du bot.`
      });
    }
  }
};
