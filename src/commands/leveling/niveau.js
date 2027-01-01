const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getLeveling, getEconomy, getLevelingConfig, db } = require('../../database/db');
const genCard = require('../../carte/holographique');
const { render } = require('../../utils/phraseEngine');
const { getMemberGender } = require('../../utils/genderHelper');
const { askChain } = require('../../utils/aiManager');
const PHRASES = require('../../data/levelPhrases');

const oneOf = list => list[Math.floor(Math.random() * list.length)];

/**
 * Phrase écrite par l'IA, dans l'ordre choisi pour « Annonces du bot ». Le pseudo n'est jamais envoyé : l'IA écrit MEMBRE.
 * null si aucune IA ne donne une phrase correcte à temps.
 */
async function aiPhrase(member, level, pct) {
  const female = getMemberGender(member).gender === 'femme';
  const res = await askChain({
    usage: 'annonces', temperature: 1, maxTokens: 120, totalMs: 4000,
    systemPrompt: 'Tu écris en français pour un serveur Discord convivial entre adultes. Ton complice, charmeur et drôle, mais tout public : rien de sexuel ni de vulgaire, aucune moquerie. Réponds uniquement avec la phrase demandée, sans guillemets, hashtag ni titre.',
    userPrompt: `Écris UNE seule phrase originale, de 8 à 25 mots, sur la progression de MEMBRE. Écris le mot MEMBRE tel quel, une seule fois, à la place du prénom, et parle à la troisième personne. MEMBRE est ${female ? 'une femme : accords au féminin' : 'un homme : accords au masculin'}. Son prochain objectif est le niveau ${level + 1}, pas encore atteint, avec ${pct} % du chemin parcouru. Inspire-toi de cette image : ${oneOf(PHRASES.ANGLES)}. Le seul chiffre autorisé est ${level + 1}, toujours présenté comme le prochain niveau.`,
    accept: raw => {
      const text = raw.replace(/[*_`"«»]/g, '').replace(/\s+/g, ' ').trim();
      const numbers = (text.match(/\d+/g) || []).every(n => Number(n) === level + 1);
      const good = text.length >= 25 && text.length <= 240 && text.split('MEMBRE').length === 2 && numbers && !/[{}<>@#|]|https?:/.test(text);
      return good ? text.replace('MEMBRE', '{A}') : null;
    }
  }).catch(() => null);
  return res?.text || null;
}

/** Texte au-dessus de la carte : phrase de l'IA, sinon phrase du bot, puis XP restante et prochaine récompense. */
async function phraseFor(member, level, pct, xpLeft, next) {
  const list = PHRASES[pct < 30 ? 'start' : pct < 75 ? 'middle' : 'near'];
  const text = render((await aiPhrase(member, level, pct)) || oneOf(list).replace(/\{N\}/g, level + 1), member, member);
  const reward = next ? ` · 🎁 Prochaine récompense au niveau **${next.level}** : <@&${next.role_id}>` : '';
  return `✨ ${text}\n-# ⚡ Encore **${xpLeft.toLocaleString('fr-FR')} XP** avant le niveau **${level + 1}**${reward}`;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('niveau')
    .setDescription("Afficher votre niveau et votre progression d'XP")
    .addUserOption(option => option.setName('membre').setDescription('Le membre à consulter (optionnel)').setRequired(false)),
  async execute(interaction) {
    await interaction.deferReply();

    const targetUser = interaction.options.getUser('membre') || interaction.user;
    const guildId = interaction.guild ? interaction.guild.id : 'DM';

    const leveling = getLeveling(guildId, targetUser.id);
    const economy = getEconomy(guildId, targetUser.id);
    
    const lvlConfig = getLevelingConfig(guildId);
    const xpRequired = require('../../utils/helpers').xpNeededForLevel(lvlConfig, leveling.level);
    const xpLeft = Math.max(0, xpRequired - leveling.xp);
    const pct = Math.min(100, Math.round((leveling.xp / xpRequired) * 100));

    // Rechercher le rôle de récompense actuel
    let roleRewardInfo = '';
    let roleRewardName = '';
    if (interaction.guild) {
      const reward = db.prepare('SELECT role_id FROM level_rewards WHERE guild_id = ? AND level <= ? ORDER BY level DESC LIMIT 1')
        .get(guildId, leveling.level);
      if (reward) {
        const role = interaction.guild.roles.cache.get(reward.role_id);
        if (role) {
          roleRewardInfo = `<@&${reward.role_id}>`;
          roleRewardName = role.name;
        }
      }
    }

    const cardData = {
      level:        leveling.level,
      xp:           leveling.xp,
      required:     xpRequired,
      messages:     leveling.total_messages || 0,
      voiceMinutes: leveling.voice_minutes || 0,
      streak:       leveling.nsfw_messages || 0, // Mappé sur FEU dans card-worker.js
      karma:        economy.karma,
      roleName:     roleRewardName || 'AUCUN'
    };

    const member = interaction.guild 
      ? (interaction.guild.members.cache.get(targetUser.id) || await interaction.guild.members.fetch(targetUser.id).catch(() => null))
      : { user: targetUser };

    const nextReward = interaction.guild
      ? db.prepare('SELECT level, role_id FROM level_rewards WHERE guild_id = ? AND level > ? ORDER BY level').all(guildId, leveling.level).find(r => interaction.guild.roles.cache.has(r.role_id))
      : null;
    // Lancée pendant le dessin de la carte, pour ne pas faire attendre deux fois
    const writing = phraseFor((interaction.guild && member) || targetUser, leveling.level, pct, xpLeft, nextReward);

    const { getMemberCardTheme } = require('../../utils/themeHelper');
    const theme = getMemberCardTheme(interaction.guild, member);

    if (member) {
      const [card, phrase] = await Promise.all([genCard(member, cardData, theme), writing]);
      if (card) {
        const mention = targetUser.id !== interaction.user.id ? `<@${targetUser.id}>` : null;
        return interaction.editReply({
          content: mention ? `${mention}\n${phrase}` : phrase,
          files: [card],
          allowedMentions: mention ? { users: [targetUser.id] } : { parse: [] }
        });
      }
    }

    const targetName = member ? member.displayName : targetUser.username;

    // Fallback embed si la génération de la carte échoue
    const embed = new EmbedBuilder()
      .setColor('#2ECC71')
      .setTitle(`✨ Niveau de ${targetName}`)
      .setThumbnail(targetUser.displayAvatarURL({ dynamic: true }))
      .addFields(
        { name: '📈 Niveau', value: `**${leveling.level}**`, inline: true },
        { name: '⚡ XP Actuel', value: `${leveling.xp.toLocaleString('fr-FR')} / ${xpRequired.toLocaleString('fr-FR')} XP (${pct}%)`, inline: true },
        { name: '⬆️ Prochain Niveau', value: `${xpLeft.toLocaleString('fr-FR')} XP restants`, inline: true },
        { name: '🎖️ Rôle de Niveau', value: roleRewardInfo || 'Aucun rôle de récompense', inline: true }
      )
      .setTimestamp();

    if (!interaction.guild) {
      embed.setFooter({ text: '💬 Message Privé (Niveau local en MP)' });
    }

    await interaction.editReply({ content: await writing, embeds: [embed], allowedMentions: { parse: [] } });
  }
};
