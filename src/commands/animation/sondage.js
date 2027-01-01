const { SlashCommandBuilder } = require('discord.js');
const { getFeature } = require('../../utils/features/config');
const { canManage } = require('../../utils/features/common');
const polls = require('../../utils/features/polls');

module.exports = {
  data: new SlashCommandBuilder().setName('sondage').setDescription('Créer un sondage rapide').setDMPermission(false)
    .addSubcommand(s => s.setName('creer').setDescription('Poser une question avec 2 à 10 réponses')
      .addStringOption(o => o.setName('question').setDescription('La question').setRequired(true).setMaxLength(200))
      .addStringOption(o => o.setName('reponses').setDescription('Séparées par une barre : Pizza | Sushi | Tacos').setRequired(true).setMaxLength(1100))
      .addStringOption(o => o.setName('duree').setDescription('Exemples : 30m, 2h, 3j (sans fin si vide)').setMaxLength(20))
      .addBooleanOption(o => o.setName('plusieurs').setDescription('Autoriser plusieurs réponses par personne'))
      .addBooleanOption(o => o.setName('votes_visibles').setDescription('Montrer qui a voté quoi')))
    .addSubcommand(s => s.setName('terminer').setDescription('Clore un sondage')
      .addIntegerOption(o => o.setName('numero').setDescription('Numéro du sondage, écrit en bas du message').setRequired(true).setMinValue(1))),
  async execute(interaction) {
    const { guild, member, options } = interaction, config = getFeature(guild.id, 'polls'), staff = canManage(member, config);
    const refuse = () => interaction.reply({ content: '❌ Tu n\'as pas le droit de gérer ce sondage.', ephemeral: true });
    if (options.getSubcommand() === 'terminer') {
      const poll = polls.get(guild.id, options.getInteger('numero'));
      if (!staff && poll?.author_id !== member.id) return refuse();
      try { await polls.finish(guild, options.getInteger('numero')); return interaction.reply({ content: 'Sondage terminé.', ephemeral: true }); } catch (error) { return interaction.reply({ content: `❌ ${error.message}`, ephemeral: true }); }
    }
    if (!staff && !config.everyone) return refuse();
    // Le bot publie à la place du membre : il doit pouvoir écrire lui-même dans ce salon
    if (!interaction.channel?.permissionsFor(member)?.has('SendMessages')) return interaction.reply({ content: '❌ Tu ne peux pas écrire dans ce salon.', ephemeral: true });
    await interaction.deferReply({ ephemeral: true });
    try {
      const r = await polls.create(guild, { channelId: interaction.channelId, question: options.getString('question'), options: options.getString('reponses').split('|'), duration: options.getString('duree'), multiple: options.getBoolean('plusieurs') || false, anonymous: !options.getBoolean('votes_visibles'), authorId: member.id });
      return interaction.editReply(`📊 Sondage n° ${r.id} publié.`);
    } catch (error) { return interaction.editReply(`❌ ${error.message}`); }
  }
};
