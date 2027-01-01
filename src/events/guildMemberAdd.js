const { EmbedBuilder, AttachmentBuilder } = require('discord.js');
const { db } = require('../database/db');
const { formatWelcomeLeaveMessage, sendLog } = require('../utils/helpers');
const { handleMemberJoinInvite } = require('../utils/inviteTracker');
const fs = require('fs');
const path = require('path');

module.exports = {
  name: 'guildMemberAdd',
  async execute(member, client) {
    const guildId = member.guild.id;

    // --- TRACKING D'INVITATIONS ---
    let inviteData = { inviterUser: null, inviteCode: 'inconnu', totalInvites: 0 };
    try {
      inviteData = await handleMemberJoinInvite(member);
    } catch (err) {
      console.error('Erreur inviteTracker join:', err);
    }

    const inviterMention = inviteData.inviterUser ? `<@${inviteData.inviterUser.id}>` : (inviteData.inviterId === 'vanity' ? 'Lien Personnalisé' : 'Inconnu');
    const extraFormat = { inviterMention, totalInvites: inviteData.totalInvites };

    // --- SYSTÈME DE BIENVENUE ---
    const config = db.prepare('SELECT * FROM welcome_leave WHERE guild_id = ?').get(guildId);
    if (config && config.welcome_channel && !config.welcome_role_filter) {
      const channel = member.guild.channels.cache.get(config.welcome_channel);
      if (channel) {
        const title = formatWelcomeLeaveMessage(config.welcome_title || 'Bienvenue !', member, extraFormat);
        const desc = formatWelcomeLeaveMessage(config.welcome_desc || 'Bienvenue {user.mention} sur le serveur !', member, extraFormat);
        const color = config.welcome_color || '#00FF00';

        const embed = new EmbedBuilder()
          .setTitle(title)
          .setDescription(desc)
          .setColor(color)
          .setTimestamp();

        const files = [];

        if (config.welcome_thumbnail) {
          embed.setThumbnail(member.user.displayAvatarURL({ dynamic: true }));
        }

        if (config.welcome_image) {
          if (config.welcome_image.startsWith('/uploads/')) {
            const absPath = path.join(__dirname, '../../public', config.welcome_image);
            if (fs.existsSync(absPath)) {
              const name = path.basename(config.welcome_image);
              files.push(new AttachmentBuilder(absPath, { name }));
              embed.setImage(`attachment://${name}`);
            }
          } else if (config.welcome_image.startsWith('http://') || config.welcome_image.startsWith('https://')) {
            embed.setImage(config.welcome_image);
          }
        }

        let authorIcon = config.welcome_author_icon;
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

        if (config.welcome_author_name) {
          embed.setAuthor({
            name: formatWelcomeLeaveMessage(config.welcome_author_name, member),
            iconURL: authorIcon ? formatWelcomeLeaveMessage(authorIcon, member) : null
          });
        }

        if (config.welcome_footer) {
          embed.setFooter({
            text: formatWelcomeLeaveMessage(config.welcome_footer, member)
          });
        }

        channel.send({ content: `<@${member.id}>`, embeds: [embed], files }).catch(console.error);
      }
    }

    // --- SYSTÈME DE QUARANTAINE ---
    // Vérifier si l'utilisateur était déjà en quarantaine avant sa déconnexion
    const isQuarantined = db.prepare('SELECT * FROM quarantined_users WHERE guild_id = ? AND user_id = ?').get(guildId, member.id);
    const quarantineConfig = db.prepare('SELECT * FROM quarantine_config WHERE guild_id = ?').get(guildId);

    if (isQuarantined && quarantineConfig && quarantineConfig.role_id) {
      const role = member.guild.roles.cache.get(quarantineConfig.role_id);
      if (role) {
        const botMember = member.guild.members.me;
        const currentRoles = member.roles.cache.filter(r => r.id !== member.guild.id);
        const unremovableRoles = currentRoles.filter(r => r.managed || r.position >= botMember.roles.highest.position);
        
        await member.roles.set(Array.from(new Set([role.id, ...unremovableRoles.keys()]))).catch(async () => {
          for (const [id, r] of currentRoles) {
            if (id !== role.id && !r.managed && r.position < botMember.roles.highest.position) {
              await member.roles.remove(r).catch(() => {});
            }
          }
          await member.roles.add(role.id).catch(() => {});
        });

        // Envoyer une notification dans le salon de quarantaine
        if (quarantineConfig.channel_id) {
          const qChannel = member.guild.channels.cache.get(quarantineConfig.channel_id);
          if (qChannel) {
            qChannel.send({
              content: `⚠️ **Alerte Quarantaine** : <@${member.id}> (${member.user.tag}) est revenu sur le serveur et a été remis automatiquement en quarantaine.`
            }).catch(console.error);
          }
        }
      }
    }

    // --- SYSTÈME D'AUTO-RÔLE À L'ARRIVÉE ---
    if (!isQuarantined) {
      try {
        const joinRoles = db.prepare('SELECT role_id FROM autoroles_on_join WHERE guild_id = ?').all(guildId);
        if (joinRoles.length > 0) {
          const botMember = member.guild.members.me;
          for (const row of joinRoles) {
            const role = member.guild.roles.cache.get(row.role_id);
            if (role && role.position < botMember.roles.highest.position) {
              await member.roles.add(role.id).catch(() => {});
            }
          }
        }
      } catch (err) {
        console.error('Erreur attribution rôles de bienvenue:', err);
      }
    }

    // --- RESTITUTION DU RÔLE D'ÂGE CONSERVÉ ---
    try {
      const savedAge = db.prepare('SELECT role_id FROM saved_user_age_roles WHERE guild_id = ? AND user_id = ?').get(guildId, member.id);
      if (savedAge && savedAge.role_id) {
        const role = member.guild.roles.cache.get(savedAge.role_id);
        const botMember = member.guild.members.me;
        const { isAgeRole } = require('../utils/roleRules');
        if (role && isAgeRole(role) && botMember && role.position < botMember.roles.highest.position) {
          await member.roles.add(role.id).catch(() => {});
          console.log(`[Rôle d'Âge Restitué] Rôle "${role.name}" réattribué à ${member.user.tag}`);
        }
      }
    } catch (err) {
      console.error('Erreur restitution rôle d\'âge:', err);
    }

    // --- FICHE D'ARRIVÉE ET ANTI-RAID ---
    require('../utils/features/moderation').onJoin(member, inviteData || {}).catch(err => console.error('[Contrôle] Arrivée :', err.message));

    // --- LOG D'ARRIVÉE ---
    const logEmbed = new EmbedBuilder()
      .setTitle('📥 Nouveau Membre')
      .setDescription(`**Utilisateur :** <@${member.id}> (${member.user.tag})\n**ID :** ${member.id}\n**Création du compte :** <t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`)
      .setColor('#00FF00')
      .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
      .setTimestamp();
    
    sendLog(member.guild, 'memberAdd', logEmbed, { isBot: member.user.bot });
  }
};
