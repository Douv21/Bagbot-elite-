const { SlashCommandBuilder } = require('discord.js');
const { getFeature } = require('../../utils/features/config');
const { canManage } = require('../../utils/features/common');
const polls = require('../../utils/features/polls');

module.exports = {
  data: new SlashCommandBuilder().setName('sondage').setDescription('Créer un sondage (question + réponses), ou en clore un (terminer)').setDMPermission(false)
    .addStringOption(o => o.setName('question').setDescription('La question').setMaxLength(200))
    .addStringOption(o => o.setName('reponses').setDescription('De 2 à 10, séparées par une barre : Pizza | Sushi | Tacos').setMaxLength(1100))
    .addStringOption(o => o.setName('duree').setDescription('Exemples : 30m, 2h, 3j (sans fin si vide)').setMaxLength(20))
    .addBooleanOption(o => o.setName('plusieurs').setDescription('Autoriser plusieurs réponses par personne'))
    .addBooleanOption(o => o.setName('votes_visibles').setDescription('Montrer qui a voté quoi'))
    .addIntegerOption(o => o.setName('terminer').setDescription('Clore un sondage en cours : choisis lequel').setMinValue(1).setAutocomplete(true)),

  async autocomplete(interaction) {
    const staff = canManage(interaction.member, getFeature(interaction.guildId, 'polls')), typed = String(interaction.options.getFocused() || '').toLowerCase();
    await interaction.respond(polls.list(interaction.guildId).filter(p => p.status === 'open' && (staff || polls.get(interaction.guildId, p.id)?.author_id === interaction.user.id) && `${p.id} ${p.question}`.toLowerCase().includes(typed))
      .slice(0, 25).map(p => ({ name: `n° ${p.id} · ${p.question}`.slice(0, 100), value: p.id })));
  },

  async execute(interaction) {
    const { guild, member, options } = interaction, config = getFeature(guild.id, 'polls'), staff = canManage(member, config);
    const refuse = () => interaction.reply({ content: '❌ Tu n\'as pas le droit de gérer ce sondage.', ephemeral: true });
    const closing = options.getInteger('terminer');
    if (closing) {
      const poll = polls.get(guild.id, closing);
      if (!staff && poll?.author_id !== member.id) return refuse();
      try { await polls.finish(guild, closing); return interaction.reply({ content: 'Sondage terminé.', ephemeral: true }); } catch (error) { return interaction.reply({ content: `❌ ${error.message}`, ephemeral: true }); }
    }
    if (!staff && !config.everyone) return refuse();
    if (!options.getString('question') || !options.getString('reponses')) return interaction.reply({ content: '📊 Indique `question` et `reponses`, par exemple : Pizza | Sushi | Tacos. Pour clore un sondage, utilise `terminer`.', ephemeral: true });
    // Le bot publie à la place du membre : il doit pouvoir écrire lui-même dans ce salon
    if (!interaction.channel?.permissionsFor(member)?.has('SendMessages')) return interaction.reply({ content: '❌ Tu ne peux pas écrire dans ce salon.', ephemeral: true });
    await interaction.deferReply({ ephemeral: true });
    try {
      const r = await polls.create(guild, { channelId: interaction.channelId, question: options.getString('question'), options: options.getString('reponses').split('|'), duration: options.getString('duree'), multiple: options.getBoolean('plusieurs') || false, anonymous: !options.getBoolean('votes_visibles'), authorId: member.id });
      return interaction.editReply(`📊 Sondage n° ${r.id} publié.`);
    } catch (error) { return interaction.editReply(`❌ ${error.message}`); }
  }
};
