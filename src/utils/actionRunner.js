const { EmbedBuilder, AttachmentBuilder } = require('discord.js');
const { getEconomy, updateEconomy, getActionGifs, getActionGifsAnyGuild } = require('../database/db');
const { generateAiActionPhrase } = require('./aiActionHelper');
const { formatGenderMessage, getMemberGender } = require('./genderHelper');
const fs = require('fs');
const path = require('path');

/**
 * Resolves target user for DM and Guild contexts.
 * In DM, if NO target is selected, automatically targets the OTHER member in the DM channel!
 */
async function resolveTarget(interaction) {
  let target = interaction.options.getUser('cible');
  if (target && !target.bot) return target;

  const userId = interaction.user.id;

  // Sur un serveur : choisir aléatoirement un membre du genre opposé depuis le cache (rapide)
  if (interaction.guild) {
    try {
      let members = interaction.guild.members.cache;
      if (members.filter(m => m.id !== userId && !m.user.bot).size < 3) {
        const fetched = await interaction.guild.members.fetch({ limit: 100 }).catch(() => null);
        if (fetched && fetched.size > 0) members = fetched;
      }
      // Ceux qui ne veulent pas être notifiés par les actions ne sont jamais tirés au hasard
      const noPing = require('./actionPing').getNoPingRole(interaction.guild.id);
      const candidates = members.filter(m => m.id !== userId && !m.user.bot && !(noPing && m.roles.cache.has(noPing)));
      if (candidates.size > 0) {
        // Toujours le genre opposé à celui de l'auteur (rôles Homme / Femme) ; les phrases s'accordent au genre de la cible
        const authorGender = getMemberGender(interaction.member);
        const wantedGender = authorGender.known
          ? (authorGender.gender === 'femme' ? 'homme' : 'femme')
          : null;
        const opposite = wantedGender
          ? candidates.filter(m => { const g = getMemberGender(m); return g.known && g.gender === wantedGender; })
          : candidates.filter(m => getMemberGender(m).known);
        const pool = opposite.size > 0 ? opposite : candidates;
        const picked = pool.random();
        if (picked) return picked.user;
      }
    } catch (e) {
      console.warn('[ActionRunner] Guild target resolution error:', e.message);
    }
    return interaction.user;
  }

  // MP ou groupe entre membres : participants notés à la réception de la commande
  const recipients = interaction.client?.dmRecipients?.get(interaction.id);
  if (recipients) {
    const otherId = recipients.find(id => id !== userId);
    const other = otherId && await interaction.client.users.fetch(otherId).catch(() => null);
    if (other && !other.bot) return other;
  }

  // In DM context: find the other person in the DM channel automatically
  if (!interaction.guild && interaction.channel) {
    try {
      const channel = interaction.channel;
      // 1. Direct recipient on channel
      if (channel.recipient && channel.recipient.id !== userId && !channel.recipient.bot) {
        return channel.recipient;
      }
      // 2. Recipients collection (Group DM or DM)
      if (channel.recipients && channel.recipients.size > 0) {
        const other = channel.recipients.find(r => r.id !== userId && !r.bot);
        if (other) return other;
      }
      // 3. Recipient ID property
      if (channel.recipientId && channel.recipientId !== userId) {
        const fetchedUser = await interaction.client.users.fetch(channel.recipientId).catch(() => null);
        if (fetchedUser && !fetchedUser.bot) return fetchedUser;
      }
      // 4. Partial channel fetch
      if (channel.partial || !channel.recipient) {
        const fullChannel = await channel.fetch().catch(() => null);
        if (fullChannel) {
          if (fullChannel.recipient && fullChannel.recipient.id !== userId && !fullChannel.recipient.bot) {
            return fullChannel.recipient;
          }
          if (fullChannel.recipients) {
            const other = fullChannel.recipients.find(u => u.id !== userId && !u.bot);
            if (other) return other;
          }
        }
      }
    } catch (e) {
      console.warn('[ActionRunner] Target DM resolution error:', e.message);
    }
  }

  return interaction.user;
}

/**
 * Gets a valid custom GIF URL for the specified action.
 * ONLY returns GIFs configured in the database for the guild (or any guild in MP).
 * If NO custom GIF is configured, returns null (NO GIF will be displayed).
 */
function getValidActionGifUrl(guildId, actionName) {
  let gifs = [];
  try {
    if (guildId) {
      gifs = getActionGifs(guildId, actionName);
    } else {
      gifs = getActionGifsAnyGuild(actionName);
    }
  } catch (e) {}

  // Filter valid URLs (HTTP/HTTPS or existing local upload)
  const valid = [];
  if (gifs && gifs.length > 0) {
    for (const g of gifs) {
      if (!g || !g.gif_url) continue;
      const url = g.gif_url.trim();
      if (url.startsWith('http://') || url.startsWith('https://')) {
        valid.push(url);
      } else if (url.startsWith('/uploads/')) {
        const absPath1 = path.join(__dirname, '../public', url);
        const absPath2 = path.join(__dirname, '../../public', url);
        if (fs.existsSync(absPath1) || fs.existsSync(absPath2)) {
          valid.push(url);
        }
      }
    }
  }

  if (valid.length > 0) {
    return valid[Math.floor(Math.random() * valid.length)];
  }

  // If no custom GIF is configured on the server (or DB in MP), return null (no GIF displayed)
  return null;
}

/**
 * Même génération, avec un délai IA plus court. Une phrase locale prend le relais si l'IA tarde.
 */
async function generateAiActionPhraseFast(actionName, actionDescription, authorMember, targetMember, isSfwOverride = null) {
  return generateAiActionPhrase(actionName, actionDescription, authorMember, targetMember, isSfwOverride, 1500);
}

module.exports = {
  resolveTarget,
  getValidActionGifUrl,
  generateAiActionPhraseFast
};
