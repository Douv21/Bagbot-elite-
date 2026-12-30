const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const B = require('../../utils/birthdays');

const when = b => (b.inDays === 0 ? '**aujourd\'hui** 🎉' : b.inDays === 1 ? 'demain' : `dans ${b.inDays} jours`);

module.exports = {
  data: new SlashCommandBuilder()
    .setName('anniversaire')
    .setDescription('Enregistrer et voir les anniversaires du serveur')
    .setDMPermission(false)
    .addSubcommand(s => s.setName('definir').setDescription('Enregistrer ta date d\'anniversaire')
      .addIntegerOption(o => o.setName('jour').setDescription('Jour (1 à 31)').setMinValue(1).setMaxValue(31).setRequired(true))
      .addIntegerOption(o => o.setName('mois').setDescription('Mois').setRequired(true).addChoices(...B.MONTHS.map((name, i) => ({ name, value: i + 1 }))))
      .addIntegerOption(o => o.setName('annee').setDescription('Année de naissance (facultatif)').setMinValue(1920)))
    .addSubcommand(s => s.setName('voir').setDescription('Voir l\'anniversaire d\'un membre')
      .addUserOption(o => o.setName('membre').setDescription('Toi par défaut')))
    .addSubcommand(s => s.setName('liste').setDescription('Voir les prochains anniversaires'))
    .addSubcommand(s => s.setName('retirer').setDescription('Supprimer ta date d\'anniversaire'))
    .addSubcommand(s => s.setName('importer').setDescription('Staff : récupérer les dates enregistrées avec DraftBot')),

  async execute(interaction) {
    const { guild, user } = interaction;
    const reply = (content, extra) => interaction.reply({ content, ephemeral: true, allowedMentions: { parse: [] }, ...extra });
    const sub = interaction.options.getSubcommand();

    if (sub === 'definir') {
      try {
        const d = B.setBirthday(guild.id, user.id, interaction.options.getInteger('jour'), interaction.options.getInteger('mois'), interaction.options.getInteger('annee'), 'membre');
        return reply(`🎂 C'est noté : ton anniversaire est le **${B.label(d)}**.${d.year ? '\nTon année de naissance n\'est montrée qu\'au staff, sauf si le message d\'anniversaire affiche l\'âge.' : ''}`);
      } catch (error) {
        return reply(`❌ ${error.message}`);
      }
    }
    if (sub === 'retirer') return reply(B.removeBirthday(guild.id, user.id) ? '🗑️ Ta date d\'anniversaire est supprimée.' : 'Aucune date enregistrée pour toi.');
    if (sub === 'voir') {
      const target = interaction.options.getUser('membre') || user;
      const row = B.getBirthday(guild.id, target.id);
      if (!row) return reply(target.id === user.id ? 'Tu n\'as pas encore de date. Utilise **/anniversaire definir**.' : `<@${target.id}> n'a pas enregistré sa date.`);
      const [b] = B.upcoming([row]);
      return reply(`🎂 Anniversaire de <@${target.id}> : **${B.label(b)}** (${when(b)}).`);
    }
    if (sub === 'liste') {
      const rows = B.upcoming(B.getBirthdays(guild.id)).filter(b => guild.members.cache.has(b.user_id));
      if (!rows.length) return reply('Aucun anniversaire enregistré. Ajoute le tien avec **/anniversaire definir**.');
      const embed = new EmbedBuilder().setTitle('🎂 Prochains anniversaires').setColor('#FF69B4')
        .setDescription(rows.slice(0, 20).map(b => `**${B.label(b)}** · <@${b.user_id}> · ${when(b)}`).join('\n'))
        .setFooter({ text: `${rows.length} anniversaire(s) enregistré(s)` });
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return reply('❌ Réservé aux membres qui gèrent le serveur.');
    B.startImport(interaction);
    return reply(`📥 **Import DraftBot prêt** (${B.IMPORT_MINUTES} minutes)\n\n1. Dans ce salon, tape la commande **/anniversaire liste** de **DraftBot**\n2. Fais défiler **toutes les pages** avec les boutons\n\nJe note les dates au passage. Une date déjà enregistrée ici n'est jamais remplacée.`);
  }
};
