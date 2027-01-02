const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { sendLog } = require('../../utils/helpers');
const {
  getConfiguredMediaChannelIds,
  getCleanupChannelIds,
  collectConfiguredChannels,
  seedMediaChannelsAuthors,
  searchMembersByQuery,
  upsertKnownMember
} = require('../../utils/memberDirectory');

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|heic|heif|avif)(\?|$)/i;
const IMAGE_LINK_RE = /https?:\/\/\S+\.(?:png|jpe?g|webp|bmp|heic|heif|avif|gif)(?:[?#]\S*)?(?=\s|$)/i;
const GIF_SITE_RE = /https?:\/\/(?:[\w-]+\.)*(?:tenor|giphy)\.com\//i;

/**
 * Photo ou image postée par le membre : fichier joint, image transférée, ou lien direct vers une image.
 * L'aperçu d'un article, une vidéo ou un GIF de réaction (Tenor, Giphy) reste un message ordinaire.
 */
function isImageMessage(msg) {
  const parts = msg ? [msg, ...(msg.messageSnapshots?.values?.() || [])] : [];
  return parts.some(part => {
    for (const att of part.attachments?.values?.() || []) {
      const type = String(att.contentType || '').toLowerCase();
      if (type ? type.startsWith('image/') : IMAGE_EXT_RE.test(String(att.name || att.url || ''))) return true;
    }
    const content = String(part.content || '');
    return IMAGE_LINK_RE.test(content) && !GIF_SITE_RE.test(content);
  });
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = {
  data: new SlashCommandBuilder()
    .setName('nettoyer-membre')
    .setDescription('Supprimer les photos d\'un membre (même parti) dans les salons choisis sur le dashboard')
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
        .setDescription('Limiter aux N derniers jours (défaut : tout l\'historique)')
        .setRequired(false)
        .setMinValue(1)
        .setMaxValue(3650)
    ),

  async autocomplete(interaction) {
    const focused = interaction.options.getFocused() || '';
    const matches = searchMembersByQuery(interaction.guild, focused);
    const choices = matches.map(m => {
      const tag = m.username ? `@${m.username}` : '';
      const badge = m.inGuild ? '' : ' [Parti]';
      const former = m.formerName ? ` · ex « ${m.formerName} »` : '';
      const label = `${m.displayName}${tag ? ` (${tag})` : ''}${former}${badge} — ${m.userId}`;
      return {
        name: label.slice(0, 100),
        value: m.userId
      };
    });
    await interaction.respond(choices);
  },

  async execute(interaction) {
    // Salons choisis dans le dashboard (onglet Automod > Nettoyage membre) ; à défaut, salons Selfie / Nude de la Star
    const cleanupIds = getCleanupChannelIds(interaction.guildId);
    const configuredIds = cleanupIds.length ? cleanupIds : getConfiguredMediaChannelIds(interaction.guildId);
    if (configuredIds.length === 0) {
      return interaction.reply({
        content: '❌ Aucun salon choisi. Sur le Dashboard : onglet **Automod**, bloc **Nettoyage d\'un membre**, sélectionnez les salons.',
        ephemeral: true
      });
    }

    await interaction.deferReply({ ephemeral: true });

    const rawInput = (interaction.options.getString('membre') || '').trim();
    const cleanedMentionOrId = rawInput.replace(/[<@!>]/g, '').trim();
    const days = interaction.options.getInteger('jours');
    const cutoffMs = days ? Date.now() - days * 24 * 60 * 60 * 1000 : 0; // 0 = tout l'historique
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
        await interaction.editReply({ content: `🔎 Recherche du pseudo \`${rawInput}\` dans l'historique des salons…` });
        await seedMediaChannelsAuthors(interaction.guild, 5);
        matches = searchMembersByQuery(interaction.guild, rawInput);
      }

      if (matches.length === 0) {
        return interaction.editReply({
          content: `❌ Aucun membre trouvé pour le pseudo \`${rawInput}\` (même dans l'historique des salons).`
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

    const { rootIds, channels } = await collectConfiguredChannels(interaction.guild, configuredIds);
    const botMember = interaction.guild.members.me;

    let scannedChannels = 0;
    let deletedCount = 0;
    let skippedChannels = 0;

    await interaction.editReply({
      content: `🧹 Suppression des photos de ${targetLabel} (\`${targetId}\`) dans **${rootIds.length}** salon(s) (${channels.length} salon(s)/fil(s) au total)${days ? `, ${days} derniers jours` : ', tout l\'historique'}…`
    });

    for (const ch of channels) {
      const perms = ch.permissionsFor(botMember);
      if (!perms || !perms.has(PermissionFlagsBits.ViewChannel) || !perms.has(PermissionFlagsBits.ReadMessageHistory) || !perms.has(PermissionFlagsBits.ManageMessages)) {
        skippedChannels++;
        continue;
      }
      scannedChannels++;

      let beforeId = undefined;
      const toBulk = [];
      const toSingle = [];
      let keepFetching = true;
      let pages = 0;

      // Tout l'historique du salon : pas de limite de pages
      while (keepFetching) {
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
        if (pages % 20 === 0) {
          await interaction.editReply({ content: `🧹 #${ch.name} : ${pages * 100} messages parcourus, ${toBulk.length + toSingle.length} à supprimer… (${scannedChannels}/${channels.length} salons)` }).catch(() => null);
        }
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

    // Ses photos protégées sont publiées par le bot : elles ne sont pas dans la liste de ses messages
    const protectedCount = await require('../../utils/features/photos').removeOf(interaction.client, interaction.guildId, targetId, [...rootIds, ...channels.map(c => c.id)], cutoffMs)
      .catch(error => { console.error('[Nettoyage] Photos protégées :', error.message); return 0; });

    const channelsList = rootIds.map(id => `<#${id}>`).join(', ');
    const embed = new EmbedBuilder()
      .setTitle('🧹 Nettoyage des photos d\'un membre')
      .setDescription(
        `**Membre ciblé :** ${targetLabel} (\`${targetId}\`)\n` +
        `**Salons ciblés (Dashboard) :** ${channelsList}\n` +
        `**Période :** ${days ? `${days} derniers jours` : 'tout l\'historique'}\n` +
        `**Messages avec photo supprimés :** **${deletedCount}**\n` +
        `**Photos protégées retirées :** **${protectedCount}**\n` +
        `**Salons/fils analysés :** ${scannedChannels} (${skippedChannels} ignorés faute de permissions)\n` +
        `**Modérateur :** <@${interaction.user.id}>`
      )
      .setColor('#E67E22')
      .setTimestamp();

    // Au-delà de 15 min, Discord n'accepte plus la modification de la réponse : on prévient en MP
    const shown = await interaction.editReply({ content: null, embeds: [embed] }).then(() => true).catch(() => false);
    if (!shown) await interaction.user.send({ embeds: [embed] }).catch(() => null);
    sendLog(interaction.guild, 'moderation', embed);
  }
};
