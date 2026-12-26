const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { sendLog } = require('../../utils/helpers');
const {
  getConfiguredMediaChannelIds,
  collectConfiguredChannels,
  seedMediaChannelsAuthors,
  searchMembersByQuery,
  upsertKnownMember
} = require('../../utils/memberDirectory');

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|heic|heif|avif)(\?|$)/i;
const IMAGE_HOST_RE = /https?:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net|i\.imgur\.com|imgur\.com|media\d*\.giphy\.com|media\d*\.tenor\.com)\//i;

function isImageMessage(msg) {
  if (!msg) return false;
  if (msg.attachments && msg.attachments.size > 0) {
    for (const att of msg.attachments.values()) {
      const ct = String(att.contentType || '').toLowerCase();
      const name = String(att.name || att.url || '').toLowerCase();
      if (ct.startsWith('image/') || IMAGE_EXT_RE.test(name)) return true;
    }
  }
  if (msg.embeds && msg.embeds.some(e => e.image || (e.thumbnail && e.type === 'image'))) {
    return true;
  }
  const content = String(msg.content || '');
  if (IMAGE_EXT_RE.test(content) || IMAGE_HOST_RE.test(content)) return true;
  return false;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = {
  data: new SlashCommandBuilder()
    .setName('nettoyer-membre')
    .setDescription('Supprimer les images (Selfie / Nude / Tease) d\'un membre par pseudo (même parti)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .setContexts([0])
    .setIntegrationTypes([0])
    .addStringOption(option =>
      option.setName('membre')
        .setDescription('Pseudo ou ID du membre (y compris s\'il a quitté le serveur)')
        .setRequired(true)
        .setAutocomplete(true)
    )
    .addIntegerOption(option =>
      option.setName('jours')
        .setDescription('Ancienneté max des images à supprimer en jours (défaut : 365 jours)')
        .setRequired(false)
        .setMinValue(1)
        .setMaxValue(365)
    ),

  async autocomplete(interaction) {
    const focused = interaction.options.getFocused() || '';
    const matches = searchMembersByQuery(interaction.guild, focused);
    const choices = matches.map(m => {
      const tag = m.username ? `@${m.username}` : '';
      const badge = m.inGuild ? '' : ' [Parti]';
      const label = `${m.displayName}${tag ? ` (${tag})` : ''}${badge} — ${m.userId}`;
      return {
        name: label.slice(0, 100),
        value: m.userId
      };
    });
    await interaction.respond(choices);
  },

  async execute(interaction) {
    const configuredIds = getConfiguredMediaChannelIds(interaction.guildId);
    if (configuredIds.length === 0) {
      return interaction.reply({
        content: '❌ Aucun salon **Selfie / Outfit** ou **Nude / Tease** n\'est configuré sur le Dashboard (onglet **Star de la semaine**).',
        ephemeral: true
      });
    }

    await interaction.deferReply({ ephemeral: true });

    const rawInput = (interaction.options.getString('membre') || '').trim();
    const cleanedMentionOrId = rawInput.replace(/[<@!>]/g, '').trim();
    const days = interaction.options.getInteger('jours') || 365;
    const cutoffMs = Date.now() - days * 24 * 60 * 60 * 1000;
    const bulkCutoffMs = Date.now() - 14 * 24 * 60 * 60 * 1000 + 60000;

    let targetId = /^\d{17,20}$/.test(cleanedMentionOrId) ? cleanedMentionOrId : null;
    let targetLabel = targetId ? `<@${targetId}>` : rawInput;

    // Résolution par pseudo si l'utilisateur n'a pas sélectionné un ID
    if (!targetId) {
      // 1. Recherche dans le cache + base known_members + bans
      let matches = searchMembersByQuery(interaction.guild, rawInput);

      // 2. Compléter avec un fetch serveur si besoin
      if (matches.length === 0) {
        const fetched = await interaction.guild.members.fetch({ query: rawInput, limit: 10 }).catch(() => null);
        if (fetched) {
          for (const m of fetched.values()) upsertKnownMember(interaction.guildId, m, 1);
        }
        const bans = await interaction.guild.bans.fetch().catch(() => null);
        if (bans) {
          for (const b of bans.values()) {
            if (b.user) upsertKnownMember(interaction.guildId, b.user, 0);
          }
        }
        matches = searchMembersByQuery(interaction.guild, rawInput);
      }

      // 3. Si toujours introuvable (ex: ancien membre ayant quitté avant l'indexation), scanner les salons Selfie/Nude/Tease
      if (matches.length === 0) {
        await interaction.editReply({ content: `🔎 Recherche du pseudo \`${rawInput}\` dans les salons Selfie / Nude / Tease...` });
        await seedMediaChannelsAuthors(interaction.guild, 5);
        matches = searchMembersByQuery(interaction.guild, rawInput);
      }

      if (matches.length === 0) {
        return interaction.editReply({
          content: `❌ Aucun membre trouvé pour le pseudo \`${rawInput}\` (même dans l'historique des salons Selfie / Nude / Tease).`
        });
      }

      const exactMatches = matches.filter(m => m.score === 0);
      const finalMatches = exactMatches.length > 0 ? exactMatches : matches;

      if (finalMatches.length > 1) {
        const list = finalMatches.slice(0, 10)
          .map(m => `• **${m.displayName}** ${m.username ? `(@${m.username})` : ''} ${m.inGuild ? '' : '[Parti] '}→ \`${m.userId}\``)
          .join('\n');
        return interaction.editReply({
          content: `⚠️ Plusieurs membres correspondent à \`${rawInput}\`. Choisissez directement la personne dans la liste d'autocomplétion ou relancez avec son ID :\n${list}`
        });
      }

      targetId = finalMatches[0].userId;
      targetLabel = `${finalMatches[0].displayName} (<@${targetId}>)`;
    }

    const { rootIds, channels } = await collectConfiguredChannels(interaction.guild);
    const botMember = interaction.guild.members.me;

    let scannedChannels = 0;
    let deletedCount = 0;
    let deletedThreads = 0;
    let skippedChannels = 0;

    await interaction.editReply({
      content: `🧹 Suppression des images de ${targetLabel} (\`${targetId}\`) dans les **${rootIds.length}** salon(s) Selfie / Nude / Tease configurés (${channels.length} salon(s)/fil(s) au total)...`
    });

    for (const ch of channels) {
      const perms = ch.permissionsFor(botMember);
      if (!perms || !perms.has(PermissionFlagsBits.ViewChannel) || !perms.has(PermissionFlagsBits.ReadMessageHistory) || !perms.has(PermissionFlagsBits.ManageMessages)) {
        skippedChannels++;
        continue;
      }
      scannedChannels++;

      // Si c'est un post de forum dont le message de départ est une image du membre
      if (ch.isThread && ch.isThread() && ch.ownerId === targetId && perms.has(PermissionFlagsBits.ManageThreads)) {
        const starter = await ch.fetchStarterMessage().catch(() => null);
        if (starter && starter.createdTimestamp >= cutoffMs && isImageMessage(starter)) {
          const ok = await ch.delete(`Nettoyage images ${targetId} par ${interaction.user.tag}`).then(() => true).catch(() => false);
          if (ok) { deletedThreads++; continue; }
        }
      }

      let beforeId = undefined;
      const toBulk = [];
      const toSingle = [];
      let keepFetching = true;
      let pages = 0;

      while (keepFetching && pages < 30) {
        pages++;
        const batch = await ch.messages.fetch({ limit: 100, ...(beforeId ? { before: beforeId } : {}) }).catch(() => null);
        if (!batch || batch.size === 0) break;

        for (const msg of batch.values()) {
          if (msg.author && !msg.author.bot) {
            upsertKnownMember(interaction.guildId, msg.member || msg.author, interaction.guild.members.cache.has(msg.author.id) ? 1 : 0);
          }
          if (msg.createdTimestamp < cutoffMs) {
            keepFetching = false;
            break;
          }
          if (msg.author?.id === targetId && isImageMessage(msg)) {
            if (msg.createdTimestamp > bulkCutoffMs) {
              toBulk.push(msg);
            } else {
              toSingle.push(msg);
            }
          }
        }

        beforeId = batch.last()?.id;
        if (batch.size < 100) break;
      }

      for (let i = 0; i < toBulk.length; i += 100) {
        const slice = toBulk.slice(i, i + 100);
        if (slice.length === 1) {
          const ok = await slice[0].delete().then(() => true).catch(() => false);
          if (ok) deletedCount++;
        } else {
          const res = await ch.bulkDelete(slice, true).catch(() => null);
          if (res) deletedCount += res.size;
        }
      }

      for (const msg of toSingle) {
        const ok = await msg.delete().then(() => true).catch(() => false);
        if (ok) deletedCount++;
        await sleep(350);
      }
    }

    const channelsList = rootIds.map(id => `<#${id}>`).join(', ');
    const embed = new EmbedBuilder()
      .setTitle('🧹 Nettoyage des Images Selfie / Nude / Tease')
      .setDescription(
        `**Membre ciblé :** ${targetLabel} (\`${targetId}\`)\n` +
        `**Salons ciblés (Dashboard) :** ${channelsList}\n` +
        `**Images supprimées :** **${deletedCount}**\n` +
        `**Posts/Fils supprimés :** **${deletedThreads}**\n` +
        `**Salons/fils analysés :** ${scannedChannels} (${skippedChannels} ignorés faute de permissions)\n` +
        `**Modérateur :** <@${interaction.user.id}>`
      )
      .setColor('#E67E22')
      .setTimestamp();

    await interaction.editReply({ content: null, embeds: [embed] });
    sendLog(interaction.guild, 'moderation', embed);
  }
};
