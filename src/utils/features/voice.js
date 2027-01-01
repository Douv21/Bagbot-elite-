/** Vocal à la demande : rejoindre un salon « créateur » ouvre un vocal personnel, supprimé quand il est vide. */
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { db } = require('../../database/db');
const { getFeature, saveFeature } = require('./config');

db.prepare('CREATE TABLE IF NOT EXISTS temp_voices (channel_id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, owner_id TEXT NOT NULL, hub_id TEXT NOT NULL)').run();

const get = channelId => db.prepare('SELECT * FROM temp_voices WHERE channel_id = ?').get(channelId || '');
const forget = channelId => db.prepare('DELETE FROM temp_voices WHERE channel_id = ?').run(channelId);
const recent = new Map(); // membre -> dernière création
const renames = new Map(); // salon -> dates des derniers changements de nom

async function openFor(state, config) {
  const { guild, member, channel: hub } = state, key = `${guild.id}:${member.id}`;
  if (Date.now() - (recent.get(key) || 0) < 10000) return;
  if (db.prepare('SELECT COUNT(*) AS n FROM temp_voices WHERE guild_id = ?').get(guild.id).n >= config.max_channels) return;
  recent.set(key, Date.now());
  if (recent.size > 500) recent.delete(recent.keys().next().value);
  const channel = await guild.channels.create({
    name: config.name.replace(/{pseudo}/g, member.displayName).slice(0, 100), type: ChannelType.GuildVoice, parent: hub.parentId, nsfw: hub.nsfw, bitrate: hub.bitrate, userLimit: config.user_limit,
    // Mêmes accès que le salon rejoint
    permissionOverwrites: [...hub.permissionOverwrites.cache.values()].map(o => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny })),
    reason: `Vocal à la demande de ${member.user.tag}`
  });
  db.prepare('INSERT INTO temp_voices VALUES (?, ?, ?, ?)').run(channel.id, guild.id, member.id, hub.id);
  try { await member.voice.setChannel(channel, 'Vocal à la demande'); } catch (_) { await removeIfEmpty(channel); } // reparti entre-temps
}

async function removeIfEmpty(channel) {
  if (!channel || !get(channel.id) || channel.members.some(m => !m.user.bot)) return;
  await channel.delete('Vocal à la demande vide').then(() => forget(channel.id), error => { if (error.code === 10003) forget(channel.id); else console.error('[Vocal] Suppression :', error.message); });
}

async function onVoice(before, after) {
  if (before.channelId === after.channelId) return;
  if (before.channel) await removeIfEmpty(before.channel);
  if (!after.channel || after.member?.user.bot) return;
  const config = getFeature(after.guild.id, 'voice');
  if (config.enabled && config.hub_ids.includes(after.channelId)) await openFor(after, config);
}

/** Crée le salon à rejoindre, avec les accès d'un vocal existant, et active la fonction. */
async function createHub(guild, { name, parentId = null, likeChannelId }) {
  name = String(name || '').trim();
  if (!name || name.length > 90) throw new Error('Donnez un nom au salon (90 caractères maximum).');
  const model = guild.channels.cache.get(String(likeChannelId || ''));
  if (model?.type !== ChannelType.GuildVoice) throw new Error('Choisissez le salon vocal dont il faut copier les accès.');
  const parent = parentId ? guild.channels.cache.get(String(parentId)) : model.parent;
  if (parentId && parent?.type !== ChannelType.GuildCategory) throw new Error('Catégorie introuvable.');
  const config = getFeature(guild.id, 'voice');
  if (config.hub_ids.length >= 10) throw new Error('10 salons créateurs maximum.');
  const channel = await guild.channels.create({
    name, type: ChannelType.GuildVoice, parent: parent?.id || null, nsfw: model.nsfw,
    permissionOverwrites: [...model.permissionOverwrites.cache.values()].map(o => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny })),
    reason: 'Salon créateur de vocaux, demandé depuis le dashboard'
  });
  // Les salons supprimés sur Discord sont oubliés au passage
  saveFeature(guild.id, 'voice', { enabled: true, hub_ids: [...config.hub_ids.filter(id => guild.channels.cache.has(id)), channel.id] });
  return channel;
}

/** Au démarrage : oublie les salons disparus et supprime ceux restés vides. */
async function sweep(client) {
  for (const row of db.prepare('SELECT * FROM temp_voices').all()) {
    const guild = client.guilds.cache.get(row.guild_id);
    if (!guild) continue;
    const channel = guild.channels.cache.get(row.channel_id);
    if (!channel) forget(row.channel_id); else await removeIfEmpty(channel);
  }
}

/** Commande /vocal : réglages par le propriétaire du salon. */
async function control(member, action, value) {
  const channel = member.voice.channel, row = get(channel?.id);
  if (!row) throw new Error('Rejoins d\'abord un vocal à la demande.');
  if (action === 'reprendre') {
    if (row.owner_id === member.id) throw new Error('Ce vocal est déjà à toi.');
    if (channel.members.has(row.owner_id)) throw new Error('Son propriétaire est encore là.');
    db.prepare('UPDATE temp_voices SET owner_id = ? WHERE channel_id = ?').run(member.id, channel.id);
    return 'Ce vocal est maintenant à toi.';
  }
  if (row.owner_id !== member.id && !member.permissions.has(PermissionFlagsBits.ManageChannels)) throw new Error('Seule la personne qui a ouvert ce vocal peut le régler.');
  if (action === 'nom') {
    const name = String(value || '').trim().slice(0, 100);
    if (!name) throw new Error('Nom invalide.');
    // Discord n'accepte que 2 changements de nom par salon toutes les 10 minutes
    const times = (renames.get(channel.id) || []).filter(t => Date.now() - t < 600000);
    if (times.length >= 2) throw new Error('Nom déjà changé 2 fois : réessaie dans quelques minutes.');
    renames.set(channel.id, [...times, Date.now()]);
    await channel.setName(name, `Demandé par ${member.user.tag}`);
    return `Nouveau nom : **${name}**`;
  }
  if (action === 'limite') {
    await channel.setUserLimit(Number(value) || 0);
    return Number(value) ? `Limite : ${value} places.` : 'Plus de limite de places.';
  }
  const lock = action === 'verrouiller';
  const hub = member.guild.channels.cache.get(row.hub_id);
  if (lock) {
    // Les personnes présentes gardent l'accès, les autres ne peuvent plus entrer
    for (const m of channel.members.values()) await channel.permissionOverwrites.edit(m.id, { Connect: true });
    for (const o of [...channel.permissionOverwrites.cache.values()]) if (o.type === 0 && o.id !== member.guild.id && o.allow.has(PermissionFlagsBits.Connect)) await channel.permissionOverwrites.edit(o.id, { Connect: false });
    if (channel.permissionsFor(member.guild.id)?.has(PermissionFlagsBits.Connect)) await channel.permissionOverwrites.edit(member.guild.id, { Connect: false });
    return '🔒 Vocal verrouillé : seules les personnes présentes peuvent revenir.';
  }
  if (!hub) throw new Error('Le salon d\'origine n\'existe plus : impossible de retrouver ses accès.');
  await channel.permissionOverwrites.set([...hub.permissionOverwrites.cache.values()].map(o => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny })), 'Vocal rouvert');
  return '🔓 Vocal ouvert.';
}

module.exports = { createHub, onVoice, sweep, control, get, removeIfEmpty };
