/** Vocal à la demande : rejoindre un salon « créateur » ouvre un vocal personnel, supprimé quand il est vide. */
const { ChannelType, OverwriteType, PermissionFlagsBits: F } = require('discord.js');
const { db } = require('../../database/db');
const { getFeature, saveFeature } = require('./config');

db.prepare('CREATE TABLE IF NOT EXISTS temp_voices (channel_id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, owner_id TEXT NOT NULL, hub_id TEXT NOT NULL)').run();

// État du vocal : les accès sont toujours recalculés en entier à partir du salon créateur
for (const column of ['locked INTEGER DEFAULT 0', 'hidden INTEGER DEFAULT 0', "allowed TEXT DEFAULT '[]'", "blocked TEXT DEFAULT '[]'"]) {
  try { db.prepare(`ALTER TABLE temp_voices ADD COLUMN ${column}`).run(); } catch (_) { /* déjà présente */ }
}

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
  db.prepare('INSERT INTO temp_voices (channel_id, guild_id, owner_id, hub_id) VALUES (?, ?, ?, ?)').run(channel.id, guild.id, member.id, hub.id);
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

const ids = text => { try { return JSON.parse(text || '[]'); } catch (_) { return []; } };
const isStaff = member => Boolean(member?.permissions?.any?.([F.ManageGuild, F.ManageChannels, F.ModerateMembers, F.KickMembers, F.BanMembers]));
/** Qui peut régler ce vocal : la personne responsable, ou le staff. */
const canManage = (member, row) => row?.owner_id === member.id || isStaff(member);

/** Accès du vocal : ceux du salon créateur, puis verrou, salon caché, invités et exclus. Le staff garde toujours l'accès. */
function accessOf(guild, hub, row) {
  const access = new Map([...hub.permissionOverwrites.cache.values()].map(o => [o.id, { id: o.id, type: o.type, allow: BigInt(o.allow.bitfield), deny: BigInt(o.deny.bitfield) }]));
  const set = (id, type, allow, deny) => {
    const o = access.get(id) || { id, type, allow: 0n, deny: 0n };
    access.set(id, { ...o, allow: (o.allow & ~deny) | allow, deny: (o.deny & ~allow) | deny });
  };
  const closed = (row.locked ? F.Connect : 0n) | (row.hidden ? F.ViewChannel : 0n), enter = F.ViewChannel | F.Connect;
  if (closed) {
    for (const o of access.values()) if (o.id !== guild.id) o.allow &= ~closed;
    set(guild.id, OverwriteType.Role, 0n, closed);
    for (const role of guild.roles.cache.values()) if (!role.managed && role.id !== guild.id && isStaff(role)) set(role.id, OverwriteType.Role, closed, 0n);
  }
  for (const id of ids(row.allowed)) set(id, OverwriteType.Member, enter, 0n);
  set(row.owner_id, OverwriteType.Member, enter, 0n);
  for (const id of ids(row.blocked)) set(id, OverwriteType.Member, 0n, enter);
  return [...access.values()];
}
/** Enregistre l'état voulu seulement si Discord a accepté les nouveaux accès. */
async function update(channel, row, changes, reason) {
  const hub = channel.guild.channels.cache.get(row.hub_id);
  if (!hub) throw new Error('Le salon d\'origine n\'existe plus : impossible de retrouver ses accès.');
  const next = { ...row, ...changes };
  await channel.permissionOverwrites.set(accessOf(channel.guild, hub, next), reason);
  db.prepare('UPDATE temp_voices SET owner_id = ?, locked = ?, hidden = ?, allowed = ?, blocked = ? WHERE channel_id = ?').run(next.owner_id, next.locked ? 1 : 0, next.hidden ? 1 : 0, next.allowed || '[]', next.blocked || '[]', channel.id);
}

const people = channel => [...channel.members.values()].filter(m => !m.user.bot);
const ACTIONS = {
  async nom({ channel, value, reason }) {
    const name = String(value || '').trim().slice(0, 100);
    if (!name) throw new Error('Nom invalide.');
    // Discord n'accepte que 2 changements de nom par salon toutes les 10 minutes
    const times = (renames.get(channel.id) || []).filter(t => Date.now() - t < 600000);
    if (times.length >= 2) throw new Error('Nom déjà changé 2 fois : réessaie dans quelques minutes.');
    renames.set(channel.id, [...times, Date.now()]);
    if (renames.size > 500) renames.delete(renames.keys().next().value);
    await channel.setName(name, reason);
    return `Nouveau nom : **${name}**`;
  },
  async limite({ channel, value, reason }) {
    if (!/^\d{1,2}$/.test(String(value))) throw new Error('Écris un nombre entre 0 et 99.');
    await channel.setUserLimit(Number(value), reason);
    return Number(value) ? `Limite : ${Number(value)} place(s).` : 'Plus de limite de places.';
  },
  async qualite({ channel, value, reason }) {
    const max = Math.floor((channel.guild.maximumBitrate || 96000) / 1000);
    if (!/^\d{1,3}$/.test(String(value)) || Number(value) < 8 || Number(value) > max) throw new Error(`Écris un nombre entre 8 et ${max}.`);
    await channel.setBitrate(Number(value) * 1000, reason);
    return `Qualité du son : ${Number(value)} kbps.`;
  },
  // Les personnes présentes gardent l'accès
  async verrouiller({ channel, row, reason }) { await update(channel, row, { locked: 1, allowed: withPresent(channel, row) }, reason); return '🔒 Vocal verrouillé : seuls les présents, les invités et le staff peuvent entrer.'; },
  async ouvrir({ channel, row, reason }) { await update(channel, row, { locked: 0 }, reason); return '🔓 Vocal ouvert.'; },
  async cacher({ channel, row, reason }) { await update(channel, row, { hidden: 1, allowed: withPresent(channel, row) }, reason); return '🙈 Vocal caché : seuls les présents, les invités et le staff le voient.'; },
  async montrer({ channel, row, reason }) { await update(channel, row, { hidden: 0 }, reason); return '👁️ Vocal de nouveau visible.'; },
  async inviter({ channel, row, target, member, reason }) {
    if (target.user.bot) throw new Error('Choisis un membre, pas un bot.');
    await update(channel, row, { allowed: JSON.stringify([...new Set([...ids(row.allowed), target.id])]), blocked: JSON.stringify(ids(row.blocked).filter(id => id !== target.id)) }, reason);
    await channel.send({ content: `📨 <@${target.id}>, **${member.displayName}** t'invite dans ce vocal.`, allowedMentions: { users: [target.id] } }).catch(() => null);
    return `📨 <@${target.id}> peut entrer, même si le vocal est verrouillé ou caché.`;
  },
  async exclure({ channel, row, target, member, reason }) {
    if (target.id === member.id) throw new Error('Tu ne peux pas t\'exclure toi-même.');
    if (target.id === row.owner_id) throw new Error('C\'est la personne responsable du vocal : change d\'abord de responsable.');
    if (isStaff(target)) throw new Error('Un membre du staff ne peut pas être exclu d\'un vocal.');
    await update(channel, row, { allowed: JSON.stringify(ids(row.allowed).filter(id => id !== target.id)), blocked: JSON.stringify([...new Set([...ids(row.blocked), target.id])]) }, reason);
    if (channel.members.has(target.id)) await target.voice.disconnect(reason).catch(() => null);
    return `🚫 <@${target.id}> ne peut plus entrer. Pour lui rouvrir le vocal : **Inviter**.`;
  },
  async transferer({ channel, row, target, reason }) {
    if (target.user.bot || !channel.members.has(target.id)) throw new Error('Cette personne doit être dans le vocal.');
    if (target.id === row.owner_id) throw new Error('Cette personne est déjà responsable.');
    await update(channel, row, { owner_id: target.id, allowed: JSON.stringify([...new Set([...ids(row.allowed), row.owner_id])]), blocked: JSON.stringify(ids(row.blocked).filter(id => id !== target.id)) }, reason);
    return `👑 <@${target.id}> est maintenant responsable du vocal.`;
  },
  async fermer({ channel, reason }) {
    await channel.delete(reason);
    forget(channel.id);
    return '🗑️ Vocal fermé.';
  }
};
const withPresent = (channel, row) => JSON.stringify([...new Set([...ids(row.allowed), ...people(channel).map(m => m.id)])]);

/** Règle un vocal à la demande. channel : celui du membre si rien n'est précisé. */
async function control(member, action, value, { channel = member.voice.channel, target = null } = {}) {
  const row = get(channel?.id);
  if (!row) throw new Error('Ce n\'est pas un vocal à la demande, ou il est déjà fermé.');
  const reason = `Vocal réglé par ${member.user.tag}`;
  if (action === 'reprendre') {
    if (row.owner_id === member.id) throw new Error('Tu es déjà responsable de ce vocal.');
    if (!channel.members.has(member.id)) throw new Error('Rejoins d\'abord ce vocal.');
    if (channel.members.has(row.owner_id)) throw new Error('La personne responsable est encore là.');
    await update(channel, row, { owner_id: member.id }, reason);
    return '👑 Tu es maintenant responsable de ce vocal.';
  }
  if (!canManage(member, row)) throw new Error('Seuls la personne responsable de ce vocal et le staff peuvent le régler.');
  if (!Object.hasOwn(ACTIONS, action)) throw new Error('Action inconnue.');
  if (['inviter', 'exclure', 'transferer'].includes(action) && !target) throw new Error('Membre introuvable.');
  return ACTIONS[action]({ channel, row, value, target, member, reason });
}
/** Vocal ouvert par ce membre, même s'il n'y est pas. */
const ownedBy = (guild, userId) => db.prepare('SELECT channel_id FROM temp_voices WHERE guild_id = ? AND owner_id = ?').all(guild.id, userId).map(r => guild.channels.cache.get(r.channel_id)).find(Boolean) || null;

module.exports = { createHub, onVoice, sweep, control, get, removeIfEmpty, canManage, isStaff, ownedBy, people, ids };
