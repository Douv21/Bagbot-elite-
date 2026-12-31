/** Réglage des logs par le pont MCP : crée les salons manquants et choisit où va chaque type de log. */
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { db } = require('../database/db');
const { CATEGORIES, BY_KEY } = require('./logCategories');

const readRow = guildId => db.prepare('SELECT * FROM logs_config WHERE guild_id = ?').get(guildId);

/** Réglage actuel : { type: salon ou null }. */
function readLogs(guildId) {
  const { resolveChannelId } = require('./logCategories');
  const row = readRow(guildId);
  return Object.fromEntries(CATEGORIES.map(c => [c.key, resolveChannelId(row, c.key)]));
}

function validate(guild, p) {
  for (const n of ['ManageChannels', 'ManageRoles']) if (!guild.members.me?.permissions.has(PermissionFlagsBits[n])) throw new Error('Permission manquante pour le bot : ' + n);
  const text = id => {
    const c = guild.channels.cache.get(String(id));
    if (!c || c.type !== ChannelType.GuildText) throw new Error('Salon texte introuvable : ' + id);
    return c;
  };
  const checkName = n => { if (typeof n !== 'string' || !n.trim() || n.length > 90) throw new Error('Nom de salon invalide.'); return n.trim(); };
  const list = (v, max) => { if (v === undefined) return []; if (!Array.isArray(v) || v.length > max) throw new Error('Liste invalide.'); return v; };
  const create = list(p.create, 8).map(c => {
    if (!/^[a-z]{1,20}$/.test(c.ref || '')) throw new Error('Repère de salon invalide.');
    const name = checkName(c.name);
    if (guild.channels.cache.some(x => x.name === name)) throw new Error(`Le salon « ${name} » existe déjà.`);
    if (c.topic !== undefined && (typeof c.topic !== 'string' || c.topic.length > 500)) throw new Error('Sujet invalide.');
    return { ref: c.ref, name, topic: c.topic, model: text(c.likeChannelId) };
  });
  if (new Set(create.map(c => c.ref)).size !== create.length) throw new Error('Repère de salon utilisé deux fois.');
  const rename = list(p.rename, 15).map(r => ({ channel: text(r.channelId), name: checkName(r.name) }));
  if (!p.channels || typeof p.channels !== 'object' || !Object.keys(p.channels).length) throw new Error('Aucun type de log indiqué.');
  const targets = Object.entries(p.channels).map(([key, value]) => {
    if (!BY_KEY.has(key)) throw new Error('Type de log inconnu : ' + key);
    if (value === null) return { key, off: true };
    const made = create.find(c => c.ref === value);
    return { key, made, channel: made ? null : text(value) };
  });
  return { create, rename, targets };
}

function summarizeLogSetup(guild, p) {
  const u = validate(guild, p);
  const lines = [`Serveur : ${guild.name}`];
  for (const c of u.create) lines.push(`• Créer #${c.name}, mêmes accès que #${c.model.name}`);
  for (const r of u.rename) lines.push(`• Renommer #${r.channel.name} en #${r.name}`);
  const groups = new Map();
  for (const t of u.targets) {
    const where = t.off ? 'Coupés' : '#' + (t.made ? t.made.name : u.rename.find(r => r.channel.id === t.channel.id)?.name || t.channel.name);
    groups.set(where, [...(groups.get(where) || []), BY_KEY.get(t.key).label]);
  }
  for (const [where, labels] of groups) lines.push(`• ${where} : ${labels.join(', ')}`);
  lines.push('• Les autres types de logs ne changent pas');
  const text = lines.join('\n');
  if (text.length > 1700) throw new Error('Demande trop longue pour être affichée en entier.');
  return text;
}

async function applyLogSetup(guild, p, reason) {
  const u = validate(guild, p), made = new Map();
  try {
    for (const c of u.create) {
      made.set(c.ref, await guild.channels.create({ name: c.name, type: ChannelType.GuildText, topic: c.topic, parent: c.model.parentId, reason,
        permissionOverwrites: [...c.model.permissionOverwrites.cache.values()].map(o => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny })) }));
    }
  } catch (error) {
    for (const c of made.values()) await c.delete('Annulation').catch(() => null);
    throw new Error(error.message + ' Rien n\'a été changé.');
  }
  const row = readRow(guild.id);
  let map = {}, active = new Set();
  if (row?.channel_id?.startsWith('{')) {
    try { map = JSON.parse(row.channel_id); } catch (_) { map = {}; }
    active = new Set(String(row.events || '').split(',').filter(k => BY_KEY.has(k)));
  } else if (row?.channel_id) {
    const { resolveChannelId } = require('./logCategories');
    for (const c of CATEGORIES) { const id = resolveChannelId(row, c.key); if (id) { map[c.key] = id; active.add(c.key); } }
  }
  for (const t of u.targets) {
    if (t.off) { map[t.key] = ''; active.delete(t.key); continue; }
    map[t.key] = (t.made ? made.get(t.made.ref) : t.channel).id;
    active.add(t.key);
  }
  db.prepare('INSERT OR REPLACE INTO logs_config (guild_id, channel_id, events) VALUES (?, ?, ?)').run(guild.id, JSON.stringify(map), [...active].join(',') || 'none');
  const failed = [];
  for (const r of u.rename) await r.channel.setName(r.name, reason).catch(() => failed.push(r.channel.name));
  return { id: guild.id, name: `${made.size} salon(s) créé(s), ${u.targets.length} types de logs réglés${failed.length ? ` ; non renommés : ${failed.join(', ')}` : ''}` };
}

module.exports = { readLogs, summarizeLogSetup, applyLogSetup };
