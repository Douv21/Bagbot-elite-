const { SlashCommandBuilder } = require('discord.js');
const { getFeature } = require('../../utils/features/config');
const { canManage } = require('../../utils/features/common');
const giveaways = require('../../utils/features/giveaways');

const byId = sub => sub.addIntegerOption(o => o.setName('numero').setDescription('Numéro du concours, écrit en bas du message').setRequired(true).setMinValue(1));
module.exports = {
  data: new SlashCommandBuilder().setName('concours').setDescription('Lancer et gérer un concours').setDMPermission(false)
    .addSubcommand(s => s.setName('creer').setDescription('Lancer un concours avec tirage au sort')
      .addStringOption(o => o.setName('lot').setDescription('Ce qu\'il y a à gagner').setRequired(true).setMaxLength(200))
      .addStringOption(o => o.setName('duree').setDescription('Exemples : 30m, 2h, 3j, 1j12h').setRequired(true).setMaxLength(20))
      .addIntegerOption(o => o.setName('gagnants').setDescription('Nombre de gagnants (1 par défaut)').setMinValue(1).setMaxValue(20))
      .addRoleOption(o => o.setName('reserve_a').setDescription('Rôle nécessaire pour participer')))
    .addSubcommand(s => byId(s.setName('terminer').setDescription('Tirer au sort maintenant')))
    .addSubcommand(s => byId(s.setName('retirage').setDescription('Tirer un autre gagnant')))
    .addSubcommand(s => byId(s.setName('annuler').setDescription('Annuler un concours en cours'))),
  async execute(interaction) {
    const { guild, member, options } = interaction, config = getFeature(guild.id, 'giveaways');
    if (!canManage(member, config)) return interaction.reply({ content: '❌ Tu n\'as pas le droit de gérer les concours.', ephemeral: true });
    await interaction.deferReply({ ephemeral: true });
    const sub = options.getSubcommand(), id = options.getInteger('numero');
    try {
      if (sub === 'creer') {
        const r = await giveaways.create(guild, { channelId: config.channel_id || interaction.channelId, prize: options.getString('lot'), duration: options.getString('duree'), winners: options.getInteger('gagnants') || 1, requiredRoleId: options.getRole('reserve_a')?.id || null, hostId: member.id });
        return interaction.editReply(`🎁 Concours n° ${r.id} publié dans ${r.channel}.`);
      }
      if (sub === 'terminer') { await giveaways.finish(guild, id); return interaction.editReply('🎉 Tirage effectué.'); }
      if (sub === 'retirage') { await giveaways.reroll(guild, id); return interaction.editReply('🎉 Nouveau gagnant tiré.'); }
      await giveaways.cancel(guild, id);
      return interaction.editReply('Concours annulé.');
    } catch (error) { return interaction.editReply(`❌ ${error.message}`); }
  }
};
