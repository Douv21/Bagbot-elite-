const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { db } = require('../../database/db');

const BOARDS = {
  argent: {
    title: '💰 Top Argent',
    color: '#F1C40F',
    sql: 'SELECT user_id, wallet, bank, (COALESCE(wallet,0) + COALESCE(bank,0)) AS score FROM economy WHERE guild_id = ? AND (COALESCE(wallet,0) + COALESCE(bank,0)) > 0 ORDER BY score DESC',
    line: r => `**${fmt(r.score)}** pièces  ·  👛 ${fmt(r.wallet)}  ·  🏦 ${fmt(r.bank)}`,
    empty: 'Personne n\'a encore de pièces.'
  },
  karma: {
    title: '✨ Top Karma',
    color: '#E91E63',
    sql: 'SELECT user_id, karma AS score FROM economy WHERE guild_id = ? AND COALESCE(karma,0) > 0 ORDER BY score DESC',
    line: r => `**${fmt(r.score)}** karma`,
    empty: 'Personne n\'a encore de karma.'
  },
  niveau: {
    title: '📈 Top Niveaux',
    color: '#3498DB',
    sql: 'SELECT user_id, level, xp, (level * 1000000000 + xp) AS score FROM leveling WHERE guild_id = ? AND (level > 0 OR xp > 0) ORDER BY level DESC, xp DESC',
    line: r => `**Niveau ${r.level}**  ·  ${fmt(r.xp)} XP`,
    empty: 'Le classement est vide pour l\'instant.'
  }
};

const fmt = n => Number(n || 0).toLocaleString('fr-FR');
const MEDALS = ['🥇', '🥈', '🥉'];

function build(sub) {
  return s => s.setName(sub).setDescription(`Classement : ${BOARDS[sub].title.slice(2).trim()}`)
    .addIntegerOption(o => o.setName('page').setDescription('Page du classement (10 membres par page)').setMinValue(1).setRequired(false));
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('top')
    .setDescription('Classements du serveur : argent, karma, niveaux')
    .setDMPermission(false)
    .addSubcommand(build('argent'))
    .addSubcommand(build('karma'))
    .addSubcommand(build('niveau')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const board = BOARDS[sub];
    const page = interaction.options.getInteger('page') || 1;
    await interaction.deferReply();

    const rows = db.prepare(board.sql).all(interaction.guildId);
    if (!rows.length) return interaction.editReply({ content: board.empty });

    const pages = Math.ceil(rows.length / 10);
    const p = Math.min(page, pages);
    const slice = rows.slice((p - 1) * 10, p * 10);

    // Pseudos en une seule requête
    const ids = slice.map(r => r.user_id);
    const members = await interaction.guild.members.fetch({ user: ids }).catch(() => null);
    const nameOf = async id => {
      const m = members?.get(id) || interaction.guild.members.cache.get(id);
      if (m) return m.displayName;
      const u = await interaction.client.users.fetch(id).catch(() => null);
      return u ? u.username : `Membre ${id}`;
    };

    const lines = [];
    for (let i = 0; i < slice.length; i++) {
      const rank = (p - 1) * 10 + i;
      const label = MEDALS[rank] || `**#${rank + 1}**`;
      lines.push(`${label} ${await nameOf(slice[i].user_id)} — ${board.line(slice[i])}`);
    }

    // Place de la personne qui demande, si elle n'est pas sur la page
    const myIndex = rows.findIndex(r => r.user_id === interaction.user.id);
    let footer = `Page ${p}/${pages} · ${rows.length} membres classés`;
    if (myIndex >= 0 && (myIndex < (p - 1) * 10 || myIndex >= p * 10)) {
      footer = `Ta place : #${myIndex + 1} · ` + footer;
    }

    const embed = new EmbedBuilder()
      .setTitle(`${board.title} — ${interaction.guild.name}`)
      .setDescription(lines.join('\n'))
      .setColor(board.color)
      .setFooter({ text: footer })
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });
  }
};
