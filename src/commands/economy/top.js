const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType } = require('discord.js');
const { db } = require('../../database/db');

const PER_PAGE = 10;
const fmt = n => Number(n || 0).toLocaleString('fr-FR');

const BOARDS = {
  argent: {
    title: '💸 Les Mécènes du Désir',
    intro: '*Ceux qui font pleuvoir les pièces… et qui peuvent tout s\'offrir.* 🔥',
    color: '#D4AF37',
    sql: 'SELECT user_id, wallet, bank, (COALESCE(wallet,0) + COALESCE(bank,0)) AS score FROM economy WHERE guild_id = ? AND (COALESCE(wallet,0) + COALESCE(bank,0)) > 0 ORDER BY score DESC',
    value: r => `**${fmt(r.score)}** 💰`,
    detail: r => `👛 ${fmt(r.wallet)} · 🏦 ${fmt(r.bank)}`,
    empty: '💸 Personne n\'a encore fait sonner ses pièces… À vous de jouer.'
  },
  karma: {
    title: '💋 Les Âmes les plus Désirées',
    intro: '*Leur charme fait des ravages : le karma les suit comme une ombre brûlante.* ✨',
    color: '#E0115F',
    sql: 'SELECT user_id, karma AS score FROM economy WHERE guild_id = ? AND COALESCE(karma,0) > 0 ORDER BY score DESC',
    value: r => `**${fmt(r.score)}** ✨`,
    detail: () => null,
    empty: '💋 Aucun cœur n\'a encore été conquis… Le karma attend ses premiers séducteurs.'
  },
  niveau: {
    title: '😈 Les Plus Insatiables',
    intro: '*Ils ne s\'arrêtent jamais. Toujours plus haut, toujours plus chaud.* 🔥',
    color: '#8E44AD',
    sql: 'SELECT user_id, level, xp FROM leveling WHERE guild_id = ? AND (level > 0 OR xp > 0) ORDER BY level DESC, xp DESC',
    value: r => `**Niv. ${r.level}**`,
    detail: r => `${fmt(r.xp)} XP en cours`,
    empty: '😈 Personne n\'a encore commencé l\'ascension… Le premier sera le plus chaud.'
  }
};

const RANKS = ['👑', '🥈', '🥉'];

async function render(interaction, sub, rows, page) {
  const board = BOARDS[sub];
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const p = Math.min(Math.max(1, page), pages);
  const slice = rows.slice((p - 1) * PER_PAGE, p * PER_PAGE);

  const members = await interaction.guild.members.fetch({ user: slice.map(r => r.user_id) }).catch(() => null);
  const nameOf = async id => {
    const m = members?.get(id) || interaction.guild.members.cache.get(id);
    if (m) return m.displayName;
    const u = await interaction.client.users.fetch(id).catch(() => null);
    return u ? u.username : 'Membre disparu';
  };

  const lines = [];
  for (let i = 0; i < slice.length; i++) {
    const rank = (p - 1) * PER_PAGE + i;
    const r = slice[i];
    const badge = RANKS[rank] || `\`#${String(rank + 1).padStart(2, ' ')}\``;
    const detail = board.detail(r);
    lines.push(`${badge} **${await nameOf(r.user_id)}** — ${board.value(r)}${detail ? `\n╰ ${detail}` : ''}`);
  }

  const myIndex = rows.findIndex(r => r.user_id === interaction.user.id);
  const mine = myIndex >= 0
    ? `Ta place : #${myIndex + 1} sur ${rows.length}`
    : 'Tu n\'es pas encore classé(e)… pas encore 😏';

  const embed = new EmbedBuilder()
    .setColor(board.color)
    .setAuthor({ name: interaction.guild.name, iconURL: interaction.guild.iconURL({ size: 64 }) || undefined })
    .setTitle(board.title)
    .setDescription(`${board.intro}\n\n${lines.join('\n')}`)
    .setFooter({ text: `${mine} · Page ${p}/${pages}` })
    .setTimestamp();

  // Vignette : le numéro 1 du classement
  const leader = rows[0] && (members?.get(rows[0].user_id) || interaction.guild.members.cache.get(rows[0].user_id));
  if (leader) embed.setThumbnail(leader.displayAvatarURL({ size: 128 }));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('top_first').setEmoji('⏮️').setStyle(ButtonStyle.Secondary).setDisabled(p <= 1),
    new ButtonBuilder().setCustomId('top_prev').setEmoji('◀️').setStyle(ButtonStyle.Secondary).setDisabled(p <= 1),
    new ButtonBuilder().setCustomId('top_page').setLabel(`${p} / ${pages}`).setStyle(ButtonStyle.Primary).setDisabled(true),
    new ButtonBuilder().setCustomId('top_next').setEmoji('▶️').setStyle(ButtonStyle.Secondary).setDisabled(p >= pages),
    new ButtonBuilder().setCustomId('top_me').setEmoji('📍').setLabel('Ma place').setStyle(ButtonStyle.Secondary).setDisabled(myIndex < 0)
  );

  return { embed, row, page: p, pages, myPage: myIndex >= 0 ? Math.floor(myIndex / PER_PAGE) + 1 : null };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('top')
    .setDescription('Classements brûlants du serveur : argent, karma, niveaux')
    .setDMPermission(false)
    .addSubcommand(s => s.setName('argent').setDescription('💸 Les plus riches du serveur'))
    .addSubcommand(s => s.setName('karma').setDescription('💋 Ceux qui ont le plus de karma'))
    .addSubcommand(s => s.setName('niveau').setDescription('😈 Les plus hauts niveaux')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    await interaction.deferReply();

    const rows = db.prepare(BOARDS[sub].sql).all(interaction.guildId);
    if (!rows.length) return interaction.editReply({ content: BOARDS[sub].empty });

    let view = await render(interaction, sub, rows, 1);
    const message = await interaction.editReply({ embeds: [view.embed], components: view.pages > 1 ? [view.row] : [] });
    if (view.pages <= 1) return;

    // Boutons sous l'embed, utilisables par la personne qui a lancé la commande pendant 5 minutes
    const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, time: 5 * 60 * 1000 });
    collector.on('collect', async btn => {
      if (btn.user.id !== interaction.user.id) {
        return btn.reply({ content: '😏 Lance ton propre `/top` pour feuilleter le classement.', ephemeral: true });
      }
      let next = view.page;
      if (btn.customId === 'top_first') next = 1;
      if (btn.customId === 'top_prev') next = view.page - 1;
      if (btn.customId === 'top_next') next = view.page + 1;
      if (btn.customId === 'top_me' && view.myPage) next = view.myPage;
      view = await render(interaction, sub, rows, next);
      await btn.update({ embeds: [view.embed], components: [view.row] }).catch(() => null);
    });
    collector.on('end', () => {
      view.row.components.forEach(c => c.setDisabled(true));
      interaction.editReply({ components: [view.row] }).catch(() => null);
    });
  }
};
