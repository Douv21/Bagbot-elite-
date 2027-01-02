/** /photo : publie une photo protégée, que chacun ouvre pour lui seul avec son pseudo en filigrane. */
const { SlashCommandBuilder, PermissionFlagsBits: P } = require('discord.js');
const { getFeature } = require('../../utils/features/config');
const photos = require('../../utils/features/photos');
const images = require('../../utils/features/images');

const builder = new SlashCommandBuilder().setName('photo').setDescription('Publier une photo protégée, avec le pseudo de celui qui regarde en filigrane').setDMPermission(false)
  .addAttachmentOption(o => o.setName('image').setDescription('Ta photo (JPG, PNG ou WebP)').setRequired(true))
  .addStringOption(o => o.setName('legende').setDescription('Un petit mot avec la photo').setMaxLength(1000));
for (const n of [2, 3, 4]) builder.addAttachmentOption(o => o.setName(`image_${n}`).setDescription('Une autre photo'));

module.exports = {
  data: builder,
  async execute(interaction) {
    const { channel, options, guild } = interaction, config = getFeature(guild.id, 'photos');
    const say = content => interaction.reply({ content, ephemeral: true });
    if (!config.enabled) return say('❌ Les photos protégées ne sont pas activées.');
    if (!channel || !photos.isAllowed(config, channel)) return say(`❌ Utilise cette commande dans ${[...config.channel_ids, ...config.required_channels].map(id => `<#${id}>`).join(', ')}.`.slice(0, 1900));
    const perms = interaction.memberPermissions;
    if (!perms?.has(P.AttachFiles) || !perms.has(channel.isThread() ? P.SendMessagesInThreads : P.SendMessages)) return say('❌ Tu ne peux pas poster de photo ici.');
    await interaction.deferReply({ ephemeral: true });
    try {
      const files = ['image', 'image_2', 'image_3', 'image_4'].map(name => options.getAttachment(name)).filter(Boolean);
      const { photo, message } = await photos.publish(channel, interaction.user, files, options.getString('legende'));
      await images.openThread(message, interaction.member?.displayName || interaction.user.username);
      try { photos.reward(channel, interaction.user.id, interaction.client); } catch (error) { console.error('[Photos] Points :', error.message); }
      await interaction.editReply({ content: `🔒 C'est publié. Personne ne voit l'originale, et elle s'efface dans ${config.keep_days} jour${config.keep_days > 1 ? 's' : ''}. Une capture d'écran reste possible.`, components: [photos.removeButton(photo)] });
    } catch (error) { await interaction.editReply(`❌ ${error.message}`); }
  }
};
