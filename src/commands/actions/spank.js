const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getEconomy, updateEconomy, getActionReward, getActionGifs, db } = require('../../database/db');

module.exports = {
  data: new SlashCommandBuilder().setContexts([0, 1, 2]).setIntegrationTypes([0, 1])
    .setName('spank')
    .setDescription("Donner une fessée coquine et passionnée (18+)")
    .addUserOption(option => option.setName('cible').setDescription('Personne ciblée (optionnel)').setRequired(false))
    .setNSFW(true)
    .setDMPermission(true),

  async execute(interaction) {
    const { resolveTarget, getValidActionGifUrl, generateAiActionPhraseFast } = require('../../utils/actionRunner');
    await interaction.deferReply();
    const guildId = interaction.guild ? interaction.guild.id : null;
    const userId = interaction.user.id;
    const target = await resolveTarget(interaction);

    const author = interaction.user;
    
    const rewardConfig = guildId ? getActionReward(guildId, 'spank') : { min_money: 5, max_money: 15, min_karma: 1, max_karma: 3 };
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

    try {
      const { generateAiActionPhrase } = require('../../utils/aiActionHelper');
      const aiPhrase = await generateAiActionPhraseFast('spank', 'Donner une fessée claquante, sensuelle et coquine', interaction.member || interaction.user, targetMember || target, (interaction.channel?.nsfw || interaction.channel?.parent?.nsfw) ? false : null);
      if (aiPhrase) {
        actionMessage = aiPhrase;
      }
    } catch (e) {
      console.warn('[Action SPANK AI]', e.message);
    }

    if (!actionMessage) {
      actionMessage = target.id === userId 
        ? `${author} s'inflige une petite fessée coquine en solo...`
        : `${author} donne une fessée retentissante et sensuelle à ${target} !`;
    }

    const embed = new EmbedBuilder()
      .setTitle("🍑 Fessée Coquine & Sensuelle")
      .setDescription(actionMessage)
      .setColor(0xE74C3C)
      .setAuthor({ name: author.username, iconURL: author.displayAvatarURL({ dynamic: true }) })
      .setTimestamp();

    let gifs = guildId ? getActionGifs(guildId, 'spank') : [];
    if (!gifs || gifs.length === 0) {
      try {
        gifs = await require('../../utils/actionGifs').getDmActionGifs('spank', interaction.user, target);
      } catch (e) {}
    }

    gifs = await require('../../utils/gifResolver').usableGifs(gifs, interaction.client);

    if (!gifs || gifs.length === 0) gifs = await require('../../utils/gifResolver').fallbackGifs('spank', interaction);

    let nsfwClip = null;

    if (!gifs || gifs.length === 0) nsfwClip = await require('../../utils/nsfwGifs').fetchNsfwClip('spank', interaction, (typeof targetMember !== 'undefined' && targetMember) || target);

    const files = nsfwClip ? [nsfwClip] : [];
    if (nsfwClip?.name.endsWith('.gif')) embed.setImage(`attachment://${nsfwClip.name}`);

    if (gifs && gifs.length > 0) {
      const rawUrl = gifs[Math.floor(Math.random() * gifs.length)].gif_url;
      if (rawUrl && rawUrl.startsWith('/uploads/')) {
        const img = await require('../../utils/gifResolver').localGifEmbed(rawUrl, files, null, require('discord.js').AttachmentBuilder);
        if (img) embed.setImage(img);
      } else if (rawUrl && (rawUrl.startsWith('http://') || rawUrl.startsWith('https://'))) {
        embed.setImage(await require('../../utils/gifResolver').resolveGifUrl(rawUrl));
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
          files,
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
          files,
          allowedMentions: mention ? await require('../../utils/actionPing').actionMentions(interaction, target) : { parse: [] }
        });
      } catch (dmErr) {
        embed.setImage(null);
        await interaction.editReply({
          content: mention,
          embeds: [embed],
          files,
          allowedMentions: mention ? await require('../../utils/actionPing').actionMentions(interaction, target) : { parse: [] }
        }).catch(e2 => console.error('[DM Reply]', e2.message));
      }
    }
  }
};
