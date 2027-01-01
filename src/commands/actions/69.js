const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require('discord.js');
const { getEconomy, updateEconomy, getActionGifs, db } = require('../../database/db');
const fs = require('fs');
const path = require('path');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('69')
    .setDescription("Faire un 69 avec quelqu\'un")
    .addUserOption(option => option.setName('cible').setDescription('Personne ciblée (optionnel)').setRequired(false))
    .setDMPermission(true),

  async execute(interaction) {
    await interaction.deferReply();
    const guildId = interaction.guild ? interaction.guild.id : null;
    const userId = interaction.user.id;
    let target = interaction.options.getUser('cible');
    if (target?.bot) target = null; // le bot ne peut pas être la cible d'une action

    if (!target) {
      target = await require('../../utils/actionRunner').resolveTarget(interaction);
    }

    const author = interaction.user;
    
    // Rangs de récompense (configurable par le Dashboard)
    const { getActionReward } = require('../../database/db');
    let minReward = 5;
    let maxReward = 15;
    let karmaMin = 1;
    let karmaMax = 3;

    if (guildId) {
      const actReward = getActionReward(guildId, '69');
      if (actReward) {
        minReward = actReward.min_money !== undefined ? actReward.min_money : 5;
        maxReward = actReward.max_money !== undefined ? actReward.max_money : 15;
        karmaMin = actReward.min_karma !== undefined ? actReward.min_karma : 1;
        karmaMax = actReward.max_karma !== undefined ? actReward.max_karma : 3;
      }
    }
    
    const karmaReward = Math.floor(Math.random() * (karmaMax - karmaMin + 1)) + karmaMin;
    const reward = Math.floor(Math.random() * (maxReward - minReward + 1)) + minReward;
    
    let totalCoins = 0;
    
    if (guildId) {
      const eco = getEconomy(guildId, userId);
      totalCoins = eco.wallet + eco.bank + reward;
      updateEconomy(guildId, userId, {
        wallet: eco.wallet + reward,
        karma: eco.karma + karmaReward
      });

      if (target && target.id !== userId && !target.bot) {
        const targetEco = getEconomy(guildId, target.id);
        updateEconomy(guildId, target.id, {
          karma: targetEco.karma + karmaReward
        });
      }
    } else {
      totalCoins = reward;
    }

    const targetMember = interaction.guild ? await interaction.guild.members.fetch(target.id).catch(() => null) : null;
    let actionMessage = "";

    // Tenter de générer une phrase unique via l'IA en temps réel
    {
      const { generateAiActionPhrase } = require('../../utils/aiActionHelper');
      const aiPhrase = await generateAiActionPhrase('69', 'Faire un 69 avec quelqu\'un', interaction.member || interaction.user, targetMember || target, (interaction.channel?.nsfw || interaction.channel?.parent?.nsfw) ? false : null);
      if (aiPhrase) {
        actionMessage = aiPhrase;
      }
    }

    // Fallback aux phrases configurées en base de données / par défaut
    if (!actionMessage) {
      actionMessage = target.id === userId 
        ? `${author} tente de faire un 69 tout seul... C\'est anatomiquement impossible !`
        : `${author} s\'entrelace sensuellement pour un 69 torride et humide avec ${target} ! || ${author} entraîne ${target} dans un 69 brûlant et passionné... || Dans un élan de désir, ${author} et ${target} s\'unissent dans un 69 extrêmement charnel ! || Corps contre corps, tête-bêche, ${author} et ${target} partagent un 69 incroyablement torride.`;

      if (guildId) {
        const { getCustomActionMessage } = require('../../database/db');
        const customMsg = getCustomActionMessage(guildId, '69');
        if (customMsg) {
          actionMessage = target.id === userId
            ? (customMsg.self_message || actionMessage)
            : (customMsg.target_message || actionMessage);
        }
      }

      // Sélectionner une phrase aléatoire si des alternatives séparées par "||" existent
      if (/\|\||\n/.test(actionMessage)) {
        const parts = actionMessage.split(/\|\||\n/).map(p => p.trim()).filter(p => p.length > 0);
        if (parts.length > 0) {
          actionMessage = parts[Math.floor(Math.random() * parts.length)];
        }
      }

      const { formatGenderMessage } = require('../../utils/genderHelper');
      actionMessage = formatGenderMessage(actionMessage, interaction.member || interaction.user, targetMember || target);
    }

    const embed = new EmbedBuilder()
      .setTitle("🍑 69")
      .setDescription(actionMessage)
      .setColor(0x8B0000)
      .setAuthor({ name: author.username, iconURL: author.displayAvatarURL({ dynamic: true }) })
      .setTimestamp();

    const files = [];
    const targetFiles = [];
    
    let gifs = [];
    if (guildId) {
      gifs = getActionGifs(guildId, '69');
    } else {
      try {
        gifs = await require('../../utils/actionGifs').getDmActionGifs('69', interaction.user, target);
      } catch (e) {
        console.error('Erreur lecture gifs en MP:', e);
      }
    }

    gifs = await require('../../utils/gifResolver').usableGifs(gifs, interaction.client);

    if (!gifs || gifs.length === 0) gifs = await require('../../utils/gifResolver').fallbackGifs('69', interaction);

    let nsfwClip = null;

    if (!gifs || gifs.length === 0) nsfwClip = await require('../../utils/nsfwGifs').fetchNsfwClip('69', interaction, (typeof targetMember !== 'undefined' && targetMember) || target);

    if (nsfwClip) { files.push(nsfwClip); if (nsfwClip.name.endsWith('.gif')) embed.setImage(`attachment://${nsfwClip.name}`); targetFiles.push(new AttachmentBuilder(nsfwClip.attachment, { name: nsfwClip.name })); }

    if (gifs && gifs.length > 0) {
      const randomGif = gifs[Math.floor(Math.random() * gifs.length)].gif_url;
      if (randomGif.startsWith('/uploads/')) {
        // Pièce jointe, ou lien public si le fichier dépasse 10 Mo (limite des pièces jointes pour un bot)
        const img = await require('../../utils/gifResolver').localGifEmbed(randomGif, files, targetFiles, AttachmentBuilder);
        if (img) embed.setImage(img);
      } else if (randomGif.startsWith('http://') || randomGif.startsWith('https://')) {
        embed.setImage(await require('../../utils/gifResolver').resolveGifUrl(randomGif));
      }
    }

    if (guildId) {
      embed.setDescription(`${actionMessage}\n\n💰 **+${reward} pièces**  ·  ✨ **+${karmaReward} Karma**`);
      embed.setFooter({ text: `Action de ${(interaction.member?.displayName || interaction.user.globalName || interaction.user.username)} · Solde : ${totalCoins} pièces · +${karmaReward} karma`, iconURL: interaction.user.displayAvatarURL({ size: 64 }) });
    } else {
      embed.setFooter({ text: `Action de ${(interaction.member?.displayName || interaction.user.globalName || interaction.user.username)} · 💬 en message privé (sans gain de pièces ni de karma)`, iconURL: interaction.user.displayAvatarURL({ size: 64 }) });
    }

    const mention = await require('../../utils/actionPing').actionMention(interaction, target);

    // Message public seulement sur un serveur où le bot est présent ; en MP entre membres, on répond à l'interaction
    let sentInChannel = false;
    if (mention && interaction.guild && interaction.channel) {
      try {
        await interaction.channel.send({
          content: mention,
          embeds: [embed],
          files: files,
          allowedMentions: await require('../../utils/actionPing').actionMentions(interaction, target)
        });
        sentInChannel = true;
        await interaction.deleteReply().catch(() => null);
      } catch (sendErr) {
        console.warn('[Action] Envoi dans le salon impossible :', sendErr.message);
      }
    }
    if (!sentInChannel) {
      await interaction.editReply({
        ...(mention ? { content: mention, allowedMentions: await require('../../utils/actionPing').actionMentions(interaction, target) } : {}),
        embeds: [embed],
        files: files
      });
    }

    // Dans une conversation entre membres, la cible voit déjà l'action : pas de MP en plus
    if (!guildId && interaction.context !== 2 && target && target.id !== userId) {
      try {
        await target.send({
          ...await require('../../utils/actionPing').actionDmFlags(interaction, target),
          content: `🔔 **<@${userId}>** vous a fait une action en MP !`,
          embeds: [embed],
          files: targetFiles
        });
      } catch (err) {
        console.error('Impossible d\'envoyer le MP de l\'action à la cible :', err);
      }
    }
  }
};
