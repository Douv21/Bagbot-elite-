const { EmbedBuilder, AttachmentBuilder, AuditLogEvent } = require('discord.js');
const { db } = require('../database/db');
const { formatWelcomeLeaveMessage, sendLog } = require('../utils/helpers');
const { handleMemberLeaveInvite } = require('../utils/inviteTracker');
const { announcesLeave } = require('../utils/leaveChannel');
const fs = require('fs');
const path = require('path');

module.exports = {
  name: 'guildMemberRemove',
  async execute(member, client) {
    const guildId = member.guild.id;
    try {
      const { markMemberLeft } = require('../utils/memberDirectory');
      markMemberLeft(member);
    } catch (_) {}

    await require('../utils/directAccess').removeDirectAccess(member.guild, member.id).catch(err => console.error('Erreur accès direct (départ):', err));

    // --- TRACKING D'INVITATIONS ---
    try {
      await handleMemberLeaveInvite(member);
    } catch (err) {
      console.error('Erreur inviteTracker leave:', err);
    }

    // --- SYSTÈME DE DÉPART ---
    const config = db.prepare('SELECT * FROM welcome_leave WHERE guild_id = ?').get(guildId);
    if (config && config.leave_channel && announcesLeave(config, member)) {
      const channel = member.guild.channels.cache.get(config.leave_channel);
      if (channel) {
        const title = formatWelcomeLeaveMessage(config.leave_title || 'Départ', member);
        const desc = formatWelcomeLeaveMessage(config.leave_desc || '{user.tag} a quitté le serveur.', member);
        const color = config.leave_color || '#FF0000';

        const embed = new EmbedBuilder()
          .setTitle(title)
          .setDescription(desc)
          .setColor(color)
          .setTimestamp();

        const files = [];

        if (config.leave_thumbnail) {
          embed.setThumbnail(member.user.displayAvatarURL({ dynamic: true }));
        }

        if (config.leave_image) {
          if (config.leave_image.startsWith('/uploads/')) {
            const absPath = path.join(__dirname, '../../public', config.leave_image);
            if (fs.existsSync(absPath)) {
              const name = path.basename(config.leave_image);
              files.push(new AttachmentBuilder(absPath, { name }));
              embed.setImage(`attachment://${name}`);
            }
          } else if (config.leave_image.startsWith('http://') || config.leave_image.startsWith('https://')) {
            embed.setImage(config.leave_image);
          }
        }

        let authorIcon = config.leave_author_icon;
        if (!authorIcon) {
          authorIcon = config.custom_bot_avatar || member.client.user.displayAvatarURL({ extension: 'png', size: 256 });
        }
        if (authorIcon) {
          if (authorIcon.startsWith('/uploads/')) {
            const absPath = path.join(__dirname, '../../public', authorIcon);
            if (fs.existsSync(absPath)) {
              const name = 'author_' + path.basename(authorIcon);
              files.push(new AttachmentBuilder(absPath, { name }));
              authorIcon = `attachment://${name}`;
            } else {
              authorIcon = null;
            }
          } else if (!authorIcon.startsWith('http://') && !authorIcon.startsWith('https://')) {
            authorIcon = null;
          }
        }

        if (config.leave_author_name) {
          embed.setAuthor({
            name: formatWelcomeLeaveMessage(config.leave_author_name, member),
            iconURL: authorIcon ? formatWelcomeLeaveMessage(authorIcon, member) : null
          });
        }

        if (config.leave_footer) {
          embed.setFooter({
            text: formatWelcomeLeaveMessage(config.leave_footer, member)
          });
        }

        channel.send({ embeds: [embed], files }).catch(console.error);
      }
    }

    // --- LOG DE DÉPART / EXPULSION ---
    let isKick = false;
    let kicker = null;
    let kickReason = null;
    try {
      const fetchedLogs = await member.guild.fetchAuditLogs({
        limit: 1,
        type: AuditLogEvent.MemberKick,
      });
      const kickLog = fetchedLogs.entries.first();
      if (kickLog && kickLog.target.id === member.id) {
        const age = Date.now() - kickLog.createdTimestamp;
        if (age < 5000) {
          isKick = true;
          kicker = kickLog.executor;
          kickReason = kickLog.reason;
        }
      }
    } catch (e) {
      console.error(e);
    }

    if (isKick) {
      const logEmbed = new EmbedBuilder()
        .setTitle('🔨 Membre Expulsé (Kick)')
        .setDescription(`**Utilisateur :** ${member.user.tag} (<@${member.id}>)\n**ID :** ${member.id}\n**Modérateur :** <@${kicker.id}> (${kicker.tag})\n**Raison :** ${kickReason || 'Aucune raison fournie'}`)
        .setColor('#D35400')
        .setTimestamp();
      sendLog(member.guild, 'moderation', logEmbed, { isBot: member.user.bot });
    } else {
      const userRolesList = member.roles.cache.filter(r => r.id !== member.guild.id).map(r => `<@&${r.id}>`).join(', ') || 'Aucun rôle';
      const logEmbed = new EmbedBuilder()
        .setTitle('📤 Départ de Membre')
        .setDescription(`**Utilisateur :** ${member.user.tag} (<@${member.id}>)\n**ID :** ${member.id}\n**Rôles possédés avant le départ :**\n${userRolesList}`)
        .setColor('#FF0000')
        .setTimestamp();
      sendLog(member.guild, 'memberRemove', logEmbed, { isBot: member.user.bot });
    }

    // --- FERMETURE AUTOMATIQUE DES TICKETS DU MEMBRE ---
    try {
      const tickets = db.prepare('SELECT * FROM active_tickets WHERE guild_id = ? AND user_id = ?').all(guildId, member.id);
      for (const ticket of tickets) {
        db.prepare('DELETE FROM active_tickets WHERE channel_id = ?').run(ticket.channel_id);
        const ticketChannel = member.guild.channels.cache.get(ticket.channel_id) || await member.guild.channels.fetch(ticket.channel_id).catch(() => null);
        if (ticketChannel) {
          await ticketChannel.delete('Fermeture automatique : le membre a quitté le serveur.').catch(() => null);
        }
      }
    } catch (err) {
      console.error('Erreur fermeture automatique tickets membre sortant:', err);
    }

    // --- REMISE À ZÉRO COMPLÈTE & CONSERVATION DU RÔLE D'ÂGE ---
    try {
      // 1. Détecter et sauvegarder le rôle d'âge (s'il en possède un)
      const { isAgeRole } = require('../utils/roleRules');
      const ageRole = member.roles.cache.find(isAgeRole);
      if (ageRole) {
        db.prepare(`
          INSERT OR REPLACE INTO saved_user_age_roles (guild_id, user_id, role_id)
          VALUES (?, ?, ?)
        `).run(guildId, member.id, ageRole.id);
      }

      // 2. Remise à zéro complète (Suppression de toutes les données du membre sur ce serveur, hors quarantaine)
      db.prepare('DELETE FROM economy WHERE guild_id = ? AND user_id = ?').run(guildId, member.id);
      db.prepare('DELETE FROM leveling WHERE guild_id = ? AND user_id = ?').run(guildId, member.id);
      db.prepare('DELETE FROM voice_xp WHERE guild_id = ? AND user_id = ?').run(guildId, member.id);
      db.prepare('DELETE FROM inventory WHERE guild_id = ? AND user_id = ?').run(guildId, member.id);
      db.prepare('DELETE FROM temporary_roles WHERE guild_id = ? AND user_id = ?').run(guildId, member.id);
      db.prepare('DELETE FROM member_locations WHERE guild_id = ? AND user_id = ?').run(guildId, member.id);
      try { db.prepare('DELETE FROM user_quests WHERE guild_id = ? AND user_id = ?').run(guildId, member.id); } catch (_) {}
      try { db.prepare('DELETE FROM user_letters WHERE guild_id = ? AND user_id = ?').run(guildId, member.id); } catch (_) {}
      try { db.prepare('DELETE FROM star_weekly_points WHERE guild_id = ? AND user_id = ?').run(guildId, member.id); } catch (_) {}

      console.log(`[Remise à Zéro] Toutes les données (Argent, Karma, Niveau, Inventaire) de ${member.user.tag} (${member.id}) ont été réinitialisées suite à son départ du serveur ${guildId}.`);
    } catch (err) {
      console.error('Erreur réinitialisation données membre sortant:', err);
    }
  }
};
