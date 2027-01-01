/** Séparateurs automatiques (pont MCP) : un séparateur se met tout seul dès qu'un membre a l'un de ses rôles, et pour tous ceux qui l'ont déjà. */
const { PermissionFlagsBits } = require('discord.js');
const { db, getAutorolesOnRole, addAutoroleOnRole } = require('../database/db');

const WAIT_MS = 45000; // le pont MCP attend 60 s au plus

function readRules(guild, p) {
  const me = guild.members.me;
  if (!me?.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('Permission manquante pour le bot : Gérer les rôles');
  if (!Array.isArray(p.rules) || !p.rules.length || p.rules.length > 20) throw new Error('Entre 1 et 20 séparateurs attendus.');
  const seen = new Set();
  return p.rules.map(rule => {
    const gives = guild.roles.cache.get(String(rule.giveRoleId || ''));
    if (!gives || gives.id === guild.id || gives.managed) throw new Error('Séparateur introuvable : ' + rule.giveRoleId);
    if (seen.has(gives.id)) throw new Error(`« ${gives.name} » est cité deux fois.`);
    seen.add(gives.id);
    if (gives.position >= me.roles.highest.position) throw new Error(`« ${gives.name} » est au-dessus du rôle du bot.`);
    // Donné automatiquement : jamais un rôle qui ouvre un salon ou donne un droit
    if (gives.permissions.bitfield !== 0n) throw new Error(`« ${gives.name} » donne des droits : seul un séparateur sans aucun droit peut être automatique.`);
    const opened = guild.channels.cache.find(c => c.permissionOverwrites?.cache?.has(gives.id));
    if (opened) throw new Error(`« ${gives.name} » est utilisé dans les permissions de #${opened.name}.`);
    const ids = [...new Set((Array.isArray(rule.triggerRoleIds) ? rule.triggerRoleIds : []).map(String))];
    if (!ids.length || ids.length > 40) throw new Error(`« ${gives.name} » : entre 1 et 40 rôles attendus.`);
    const triggers = ids.map(id => {
      const role = guild.roles.cache.get(id);
      if (!role || role.id === guild.id || role.id === gives.id) throw new Error('Rôle introuvable : ' + id);
      return role;
    });
    return { gives, triggers };
  });
}

const missing = (rule, members) => [...members.values()].filter(m => !m.user.bot && !m.roles.cache.has(rule.gives.id) && rule.triggers.some(t => m.roles.cache.has(t.id)));

/** Discord limite la lecture de la liste complète : on se sert de celle du bot quand elle est à jour. */
async function allMembers(guild) {
  const cache = guild.members.cache;
  if (cache?.size && cache.size >= guild.memberCount) return cache;
  try { return await guild.members.fetch(); } catch (error) {
    const wait = Number((/Retry after ([\d.]+)/i.exec(error.message) || [])[1]);
    if (!wait || wait > 30) throw error;
    await new Promise(resolve => setTimeout(resolve, wait * 1000 + 500));
    return guild.members.fetch();
  }
}

async function summarizeAutoRoles(guild, p) {
  const rules = readRules(guild, p), members = await allMembers(guild);
  const text = [`Serveur : ${guild.name}`, ...rules.map(r => `• « ${r.gives.name.replace(/[▂━—╭╮]+/g, '').trim()} » se met tout seul avec : ${r.triggers.map(t => t.name).join(', ')}. À ajouter maintenant à ${missing(r, members).length} membre(s).`),
    '• Les séparateurs ne donnent aucun droit. Aucun rôle retiré, les règles existantes sont gardées.'].join('\n');
  if (text.length > 1700) throw new Error('Demande trop longue pour être affichée en entier : fais-la en plusieurs fois.');
  return text;
}

async function applyAutoRoles(guild, p, reason) {
  const rules = readRules(guild, p), known = new Set(getAutorolesOnRole(guild.id).map(r => `${r.trigger_role_id}:${r.target_role_id}`));
  const members = await allMembers(guild); // avant d'enregistrer : un refus de Discord ne laisse rien à moitié fait
  let added = 0;
  db.transaction(() => { for (const r of rules) for (const t of r.triggers) if (!known.has(`${t.id}:${r.gives.id}`)) { addAutoroleOnRole(guild.id, t.id, r.gives.id); added++; } })();
  const todo = new Map();
  for (const r of rules) for (const m of missing(r, members)) todo.set(m, [...(todo.get(m) || []), r.gives.id]);
  let done = 0, failed = 0, timer;
  const work = (async () => {
    for (const [member, ids] of todo) await member.roles.add(ids, reason).then(() => done++, error => { failed++; console.error('[Séparateurs]', member.id, error.message); });
    console.log(`[Séparateurs] ${done} membre(s) mis à jour, ${failed} échec(s).`);
  })();
  await Promise.race([work, new Promise(resolve => { timer = setTimeout(resolve, WAIT_MS); })]);
  clearTimeout(timer);
  const rest = todo.size - done - failed;
  return { id: guild.id, name: `${added} règle(s) ajoutée(s), ${done} membre(s) mis à jour sur ${todo.size}${failed ? `, ${failed} échec(s)` : ''}${rest ? `, ${rest} encore en cours` : ''}` };
}

module.exports = { summarizeAutoRoles, applyAutoRoles };
