/** Descriptions de salons (pont MCP) : ne remplit que les descriptions vides, sauf demande explicite de remplacement. */
const { PermissionFlagsBits, ChannelType } = require('discord.js');

const TYPES = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum]);
const LIMIT = 1700;

function validateTopics(guild, p) {
  if (!guild.members.me?.permissions.has(PermissionFlagsBits.ManageChannels)) throw new Error('Permission manquante pour le bot : Gérer les salons');
  if (!Array.isArray(p.items) || !p.items.length || p.items.length > 30) throw new Error('Entre 1 et 30 salons attendus.');
  const seen = new Set();
  return p.items.map(item => {
    const channel = guild.channels.cache.get(String(item.channelId || ''));
    if (!channel || !TYPES.has(channel.type)) throw new Error('Salon sans description possible : ' + item.channelId);
    if (seen.has(channel.id)) throw new Error(`#${channel.name} est cité deux fois.`);
    seen.add(channel.id);
    const patch = {};
    if (item.topic !== undefined) {
      if (typeof item.topic !== 'string' || !item.topic.trim() || item.topic.length > 1024) throw new Error(`Description invalide pour #${channel.name}.`);
      if (channel.topic && item.replace !== true) throw new Error(`#${channel.name} a déjà une description : elle est conservée.`);
      patch.topic = item.topic.trim();
    }
    if (item.nsfw !== undefined) {
      // Marquer 18+ est possible, jamais l'inverse
      if (item.nsfw !== true) throw new Error('Seul le passage en 18+ est possible ici.');
      patch.nsfw = true;
    }
    if (!Object.keys(patch).length) throw new Error(`Rien à changer pour #${channel.name}.`);
    return { channel, patch };
  });
}

function summarizeTopics(guild, p) {
  const text = [`Serveur : ${guild.name}`, 'Descriptions de salons :', ...validateTopics(guild, p).map(({ channel, patch }) =>
    `• #${channel.name}${patch.nsfw ? ' (devient 18+)' : ''}${patch.topic ? `${channel.topic ? ' (remplacée)' : ''} : ${patch.topic}` : ''}`)].join('\n');
  if (text.length > LIMIT) throw new Error(`Demande trop longue pour être affichée en entier (${text.length} caractères) : fais-la en plusieurs fois.`);
  return text;
}

async function applyTopics(guild, p, reason) {
  const items = validateTopics(guild, p);
  let done = 0;
  for (const { channel, patch } of items) {
    try { await channel.edit({ ...patch, reason }); done++; } catch (error) { throw new Error(`${done} salon(s) réglé(s) sur ${items.length}, puis échec sur #${channel.name} : ${error.message}`); }
  }
  return { id: guild.id, name: `${done} description(s) de salon réglée(s)` };
}

module.exports = { summarizeTopics, applyTopics };
