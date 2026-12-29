const { db } = require('../database/db');
const { addXP, sendLog } = require('../utils/helpers');
const { EmbedBuilder } = require('discord.js');

const { getLevelingConfig } = require('../database/db');
const { isXpIgnoredChannel } = require('../utils/helpers');

const MAX_SESSION_MIN = 8 * 60; // plafond : un chrono resté ouvert (redémarrage du bot…) ne rapporte pas plus de 8 h

/** Le membre compte-t-il pour l'XP vocale ? Pas en muet, sourd (micro ou serveur), dans le salon AFK ou un salon sans XP. */
function isActiveVoice(state, cfg) {
  const ch = state?.channel;
  if (!ch || state.member?.user?.bot) return false;
  if (state.selfMute || state.selfDeaf || state.serverMute || state.serverDeaf) return false;
  if (ch.id === state.guild?.afkChannelId) return false;
  if (isXpIgnoredChannel(cfg, ch)) return false;
  return true;
}

/** Ferme le chrono d'un membre et verse l'XP vocale accumulée. */
async function closeVoiceSession(guild, member) {
  const guildId = guild.id;
  const record = db.prepare('SELECT join_time FROM voice_xp WHERE guild_id = ? AND user_id = ?').get(guildId, member.id);
  if (!record) return;
  db.prepare('DELETE FROM voice_xp WHERE guild_id = ? AND user_id = ?').run(guildId, member.id);
  const durationMins = Math.min(MAX_SESSION_MIN, Math.floor((Date.now() - (record.join_time || Date.now())) / 60000));
  if (durationMins <= 0) return;
  db.prepare('INSERT OR IGNORE INTO leveling (guild_id, user_id) VALUES (?, ?)').run(guildId, member.id);
  db.prepare('UPDATE leveling SET voice_minutes = voice_minutes + ? WHERE guild_id = ? AND user_id = ?').run(durationMins, guildId, member.id);
  const perMin = Number(getLevelingConfig(guildId).voice_xp_per_min ?? 10);
  const systemChannel = guild.systemChannel || guild.channels.cache.find(c => c.isTextBased());
  await addXP(guild, member, durationMins * perMin, systemChannel);
}

/**
 * Recalcule le chrono de chaque membre concerné : il tourne seulement si le membre est actif (ni muet, ni sourd, ni AFK)
 * et qu'au moins une autre personne active est dans le même salon.
 */
async function refreshVoiceSessions(guild, channels, cfg) {
  const now = Date.now();
  for (const ch of channels) {
    if (!ch?.members) continue;
    const active = ch.members.filter(m => !m.user.bot && isActiveVoice(m.voice, cfg));
    for (const m of ch.members.values()) {
      if (m.user.bot) continue;
      const eligible = active.has(m.id) && active.size >= 2;
      const hasRecord = db.prepare('SELECT 1 FROM voice_xp WHERE guild_id = ? AND user_id = ?').get(guild.id, m.id);
      if (eligible && !hasRecord) {
        db.prepare('INSERT OR REPLACE INTO voice_xp (guild_id, user_id, join_time) VALUES (?, ?, ?)').run(guild.id, m.id, now);
      } else if (!eligible && hasRecord) {
        await closeVoiceSession(guild, m);
      }
    }
  }
}

module.exports = {
  name: 'voiceStateUpdate',
  async execute(oldState, newState, client) {
    const member = newState.member;
    if (!member || member.user.bot) return;

    const guild = newState.guild;
    const oldChannel = oldState.channel;
    const newChannel = newState.channel;

    // Journaux de connexion / déconnexion / changement de salon
    if (!oldChannel && newChannel) {
      sendLog(guild, 'voiceState', new EmbedBuilder()
        .setTitle('🔊 Connexion Vocale')
        .setDescription(`**Membre :** ${member.user.tag} (<@${member.id}>)\n**Salon :** \`${newChannel.name}\``)
        .setColor('#2ECC71').setTimestamp());
    } else if (oldChannel && !newChannel) {
      sendLog(guild, 'voiceState', new EmbedBuilder()
        .setTitle('🔇 Déconnexion Vocale')
        .setDescription(`**Membre :** ${member.user.tag} (<@${member.id}>)\n**Salon quitté :** \`${oldChannel.name}\``)
        .setColor('#E74C3C').setTimestamp());
    } else if (oldChannel && newChannel && oldChannel.id !== newChannel.id) {
      sendLog(guild, 'voiceState', new EmbedBuilder()
        .setTitle('🔄 Changement de Salon Vocal')
        .setDescription(`**Membre :** ${member.user.tag} (<@${member.id}>)\n**Ancien salon :** \`${oldChannel.name}\`\n**Nouveau salon :** \`${newChannel.name}\``)
        .setColor('#3498DB').setTimestamp());
    }

    try {
      const cfg = getLevelingConfig(guild.id);
      // Le membre a quitté le vocal ou changé de salon : on clôt son chrono avant de recalculer
      if (oldChannel && (!newChannel || oldChannel.id !== newChannel.id)) await closeVoiceSession(guild, member);
      // Recalcul pour tous les membres des salons touchés (départ, arrivée, micro coupé, sourdine…)
      const touched = [oldChannel, newChannel].filter(Boolean).filter((c, i, a) => a.findIndex(x => x.id === c.id) === i);
      await refreshVoiceSessions(guild, touched, cfg);
    } catch (err) {
      console.error('[XP vocal]', err.message);
    }
  }
};
