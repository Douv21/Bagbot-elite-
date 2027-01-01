const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require('discord.js');
const { getEconomy, updateEconomy, getActionReward, getActionGifs, db } = require('../../database/db');
const fs = require('fs');
const path = require('path');

module.exports = {
  data: new SlashCommandBuilder().setContexts([0, 1, 2]).setIntegrationTypes([0, 1])
    .setName('patpat')
    .setDescription("Donner de petits tapotements mignons sur la tête de quelqu'un (SFW)")
    .addUserOption(option => option.setName('cible').setDescription('Personne ciblée').setRequired(false))
    .setDMPermission(true),

  async execute(interaction) {
    const { resolveTarget, getValidActionGifUrl, generateAiActionPhraseFast } = require('../../utils/actionRunner');
    await interaction.deferReply();
    const guildId = interaction.guild ? interaction.guild.id : null;
    const userId = interaction.user.id;
    const target = await resolveTarget(interaction);

    const author = interaction.user;
    
    const rewardConfig = guildId ? getActionReward(guildId, 'patpat') : { min_money: 5, max_money: 15, min_karma: 1, max_karma: 3 };
    const minReward = rewardConfig.min_money;
    const maxReward = rewardConfig.max_money;
    const karmaMin = rewardConfig.min_karma;
    const karmaMax = rewardConfig.max_karma;
    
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
    } else {
      totalCoins = reward;
    }

    const targetMember = interaction.guild ? await interaction.guild.members.fetch(target.id).catch(() => null) : null;
    let actionMessage = "";

    const { generateAiActionPhrase } = require('../../utils/aiActionHelper');
    const aiPhrase = await generateAiActionPhraseFast('patpat', 'Faire un doux tapotement mignon sur la tête de quelqu\'un', interaction.member || interaction.user, targetMember || target);
    if (aiPhrase) {
      actionMessage = aiPhrase;
    }

    if (!actionMessage) {
      actionMessage = target.id === userId 
        ? `${author} se tapote doucement la tête.`
        : `${author} tapote gentiment la tête de ${target} avec affection.`;
    }

    const embed = new EmbedBuilder()
      .setTitle("🫳 Patpat (Tapotement)")
      .setDescription(actionMessage)
      .setColor(0x3498DB)
      .setAuthor({ name: author.username, iconURL: author.displayAvatarURL({ dynamic: true }) })
      .setTimestamp();

    const files = [];
    let gifs = guildId ? getActionGifs(guildId, 'patpat') : [];
    if (!gifs || gifs.length === 0) {
      try {
        gifs = await require('../../utils/actionGifs').getDmActionGifs('patpat', interaction.user, target);
      } catch (e) {}
    }

    gifs = await require('../../utils/gifResolver').usableGifs(gifs, interaction.client);

    if (!gifs || gifs.length === 0) gifs = await require('../../utils/gifResolver').fallbackGifs('patpat', interaction);

    const usable = (gifs || []).map(g => g.gif_url).filter(Boolean);
    const randomGif = usable.length ? usable[Math.floor(Math.random() * usable.length)] : null;
    if (randomGif) {
      if (randomGif.startsWith('/uploads/')) {
        // Pièce jointe, ou lien public si le fichier dépasse 10 Mo (limite des pièces jointes pour un bot)
        const img = await require('../../utils/gifResolver').localGifEmbed(randomGif, files, null, AttachmentBuilder);
        if (img) embed.setImage(img);
      } else if (randomGif.startsWith('http://') || randomGif.startsWith('https://')) {
        embed.setImage(await require('../../utils/gifResolver').resolveGifUrl(randomGif));
      }
    }

    if (guildId) {
      embed.setDescription(`${actionMessage}\n\n💰 **+${reward} pièces**  ·  ✨ **+${karmaReward} Karma**`);
      embed.setFooter({ text: `Action de ${(interaction.member?.displayName || interaction.user.globalName || interaction.user.username)} · Solde : ${totalCoins} pièces · +${karmaReward} karma`, iconURL: interaction.user.displayAvatarURL({ size: 64 }) });
    } else {
      embed.setFooter({ text: `Action de ${(interaction.member?.displayName || interaction.user.globalName || interaction.user.username)} · 💬 en message privé`, iconURL: interaction.user.displayAvatarURL({ size: 64 }) });
    }
    const mention = await require('../../utils/actionPing').actionMention(interaction, target);

    // Message public seulement sur un serveur où le bot est présent ; en MP entre membres, on répond à l'interaction
    let sentInChannel = false;
    if (mention && interaction.guild && interaction.channel) {
      try {
        await interaction.channel.send({
          content: mention,
          embeds: [embed],
          allowedMentions: await require('../../utils/actionPing').actionMentions(interaction, target)
        });
        sentInChannel = true;
        await interaction.deleteReply().catch(() => null);
      } catch (sendErr) {
        console.warn('[Action] Envoi dans le salon impossible :', sendErr.message);
      }
    }
    if (!sentInChannel) {
      try {
        await interaction.editReply({
          content: mention,
          embeds: [embed],
          allowedMentions: mention ? await require('../../utils/actionPing').actionMentions(interaction, target) : { parse: [] }
        });
      } catch (dmErr) {
        embed.setImage(null);
        await interaction.editReply({
          content: mention,
          embeds: [embed],
          allowedMentions: mention ? await require('../../utils/actionPing').actionMentions(interaction, target) : { parse: [] }
        }).catch(e2 => console.error('[DM Reply]', e2.message));
      }
    }
  }
};
