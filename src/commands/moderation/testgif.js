const { SlashCommandBuilder, PermissionFlagsBits, AttachmentBuilder } = require('discord.js');
const fs = require('fs');
const path = require('path');

const ACTIONS = fs.readdirSync(path.join(__dirname, '../actions')).map(f => f.replace(/\.js$/, '')).sort();

/**
 * Diagnostic des GIF d'une action, utilisable depuis Discord (téléphone compris), réservé aux administrateurs.
 * Réponse visible par vous seul : GIF configurés, source automatique, recherche RedGifs étape par étape.
 */
module.exports = {
  data: new SlashCommandBuilder()
    .setName('testgif')
    .setDescription('Admin : vérifier pourquoi une action affiche ou non un GIF')
    .addStringOption(o => o.setName('action').setDescription('Action à tester').setRequired(true).setAutocomplete(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),

  async autocomplete(interaction) {
    const q = interaction.options.getFocused().toLowerCase();
    const list = ['toutes', ...ACTIONS].filter(a => a.includes(q)).slice(0, 25);
    await interaction.respond(list.map(a => ({ name: a === 'toutes' ? 'toutes (contrôle de chaque action +18)' : a, value: a })));
  },

  async execute(interaction) {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Réservé aux administrateurs.', ephemeral: true });
    }
    const action = interaction.options.getString('action').toLowerCase().trim();
    if (action !== 'toutes' && !ACTIONS.includes(action)) return interaction.reply({ content: `❌ Action inconnue : ${action}`, ephemeral: true });
    await interaction.deferReply({ ephemeral: true });

    // Contrôle de toutes les recherches +18 : une ligne par action
    if (action === 'toutes') {
      const nsfwAll = require('../../utils/nsfwGifs');
      const out = ['**Contrôle des GIF +18 (RedGifs)**'];
      const { log: l0, warn: w0 } = console;
      const seen = [];
      console.log = console.warn = (...a) => { const m = a.join(' '); if (m.startsWith('[GIF +18]')) seen.push(m); else l0(...a); };
      try {
        for (const [act, entry] of Object.entries(nsfwAll.SEARCH)) {
          const raw = typeof entry === 'object' && !Array.isArray(entry) ? [].concat(entry.m, entry.f) : [].concat(entry);
          const parts = [];
          for (const q of raw) {
            const n0 = seen.length;
            const gifs = await nsfwAll.search(q).catch(err => { seen.push(err.message); return []; });
            const tagLine = seen.slice(n0).find(x => x.includes('(tag ')) || '';
            const tag = (tagLine.match(/\(tag ([^)]+)\)/) || [])[1] || q;
            parts.push(`${gifs.length ? '✅' : '❌'} ${tag} ${gifs.length}`);
          }
          out.push(`/${act} : ${parts.join(' · ')}`);
        }
      } finally {
        console.log = l0; console.warn = w0;
      }
      out.push('Chiffre = clips retenus pour ce tag. Une action est couverte si au moins un de ses tags est ✅ (homme et femme pour celles qui en ont deux).');
      return interaction.editReply({ content: out.join('\n').slice(0, 1990) });
    }

    const { db } = require('../../database/db');
    const { resolveGifUrl, isDirectImage, NEKOS } = require('../../utils/gifResolver');
    const nsfw = require('../../utils/nsfwGifs');
    const lines = [`**Diagnostic GIF de /${action}**`];

    // 1. GIF configurés (ce serveur, puis les autres, utilisés en MP)
    const here = db.prepare('SELECT gif_url FROM action_gifs WHERE guild_id = ? AND action_name = ?').all(interaction.guildId, action);
    const elsewhere = db.prepare('SELECT gif_url FROM action_gifs WHERE guild_id != ? AND action_name = ?').all(interaction.guildId, action);
    lines.push(`📁 GIF configurés : **${here.length}** sur ce serveur, ${elsewhere.length} ailleurs`);
    for (const g of here.slice(0, 10)) {
      const u = String(g.gif_url || '');
      let state;
      const { DISCORD_CDN, discordLinkExpired } = require('../../utils/gifResolver');
      const abs = path.join(__dirname, '../../../public', u);
      if (u.startsWith('/uploads/')) {
        if (!fs.existsSync(abs)) state = '❌ fichier introuvable';
        else {
          const mo = fs.statSync(abs).size / 1024 / 1024;
          state = mo > 9.5 ? `⚠ fichier de ${mo.toFixed(1)} Mo (trop lourd pour une pièce jointe : envoyé par lien public)` : `✅ fichier présent (${mo.toFixed(1)} Mo)`;
        }
      } else if (DISCORD_CDN.test(u)) state = discordLinkExpired(u) ? '⚠ lien Discord expiré (sera copié sur le serveur au prochain usage si possible)' : 'ℹ lien Discord (copié sur le serveur au prochain usage)';
      else if (/^https?:\/\//.test(u)) {
        const direct = await resolveGifUrl(u);
        state = !isDirectImage(direct) ? '❌ lien de page, pas d\'image'
          : direct !== u ? `✅ lien converti en lien direct (${direct.slice(0, 60)})` : '✅ lien d\'image';
      }
      else state = '❌ lien invalide';
      lines.push(`  • ${state} — ${u.slice(0, 90)}`);
    }
    if (here.length) lines.push('ℹ Les GIF marqués ❌ sont ignorés (le GIF automatique prend le relais) : supprimez-les dans le dashboard.');

    // 2. Source automatique
    if (NEKOS[action]) lines.push(`🌸 GIF automatique tout public : nekos.best (« ${NEKOS[action]} »)`);
    if (!nsfw.SEARCH[action] && !NEKOS[action]) lines.push('⚠ Aucune source automatique pour cette action.');

    // 3. Recherche RedGifs, journal capturé
    let file = null;
    if (nsfw.SEARCH[action]) {
      lines.push(`🔞 ffmpeg : ${nsfw.hasFfmpeg() ? '✅ installé' : '❌ absent (sudo apt install ffmpeg) : vidéo au lieu de GIF'}`);
      lines.push(`🔞 Salon NSFW : ${(interaction.channel?.nsfw || interaction.channel?.parent?.nsfw) ? 'oui' : 'non (le GIF +18 ne s\'affiche que dans un salon NSFW ou en MP)'}`);
      const log = [];
      const keep = fn => (...a) => { if (String(a[0]).startsWith('[GIF +18]')) log.push(a.join(' ').replace('[GIF +18] ', '')); else fn(...a); };
      const { log: l0, warn: w0 } = console;
      console.log = keep(l0); console.warn = keep(w0);
      try {
        // Recherche faite comme dans un salon NSFW ; le GIF n'est joint que si ce salon l'est vraiment
        file = await nsfw.fetchNsfwClip(action, { guild: interaction.guild, channel: { nsfw: true } }, interaction.member);
      } finally {
        console.log = l0; console.warn = w0;
      }
      log.slice(0, 12).forEach(x => lines.push(`  › ${x.slice(0, 160)}`));
      lines.push(file ? `✅ Résultat : ${file.name}` : '❌ Résultat : aucun GIF obtenu');
    }

    const files = file && (interaction.channel?.nsfw || interaction.channel?.parent?.nsfw) ? [new AttachmentBuilder(file.attachment, { name: file.name })] : [];
    await interaction.editReply({ content: lines.join('\n').slice(0, 1990), files });
  }
};
