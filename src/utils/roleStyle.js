/** Présentation des rôles (pont MCP) : noms, couleurs, affichage séparé et ordre en une seule approbation, avec sauvegarde. */
const { PermissionFlagsBits } = require('discord.js');
const { db } = require('../database/db');
const { validateArrange, arrangeRoles } = require('./roleArranger');

db.prepare(`CREATE TABLE IF NOT EXISTS role_backups_style (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, created_at INTEGER NOT NULL, restored_at INTEGER, data_json TEXT NOT NULL)`).run();

const HEX = /^#[0-9a-f]{6}$/i;
const LIMIT = 1700;
const hex = n => '#' + (n || 0).toString(16).padStart(6, '0');

function editable(guild, id) {
  const role = guild.roles.cache.get(String(id || ''));
  if (!role || role.id === guild.id) throw new Error('Rôle introuvable : ' + id);
  if (role.managed) throw new Error(`« ${role.name} » appartient à un bot ou à Discord.`);
  if (role.position >= guild.members.me.roles.highest.position) throw new Error(`« ${role.name} » est au-dessus du rôle du bot.`);
  return role;
}

function validateStyle(guild, p) {
  if (!guild.members.me?.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('Permission manquante pour le bot : Gérer les rôles');
  const raw = p.roles || [];
  if (!Array.isArray(raw) || raw.length > 80 || (!raw.length && !p.groups)) throw new Error('Entre 1 et 80 rôles attendus.');
  const seen = new Set();
  const roles = raw.map(r => {
    const role = editable(guild, r.roleId);
    if (seen.has(role.id)) throw new Error(`« ${role.name} » est cité deux fois.`);
    seen.add(role.id);
    const patch = {};
    if (r.name !== undefined) {
      if (typeof r.name !== 'string' || !r.name.trim() || r.name.trim().length > 100) throw new Error('Nom de rôle invalide.');
      if (r.name.trim() !== role.name) patch.name = r.name.trim();
    }
    if (r.color !== undefined) {
      if (!HEX.test(r.color)) throw new Error('Couleur invalide (format #RRGGBB).');
      if (parseInt(r.color.slice(1), 16) !== (role.color || 0)) patch.color = parseInt(r.color.slice(1), 16);
    }
    if (r.hoist !== undefined) {
      if (typeof r.hoist !== 'boolean') throw new Error('hoist invalide.');
      if (r.hoist !== Boolean(role.hoist)) patch.hoist = r.hoist;
    }
    return { role, patch };
  }).filter(r => Object.keys(r.patch).length);
  const renamed = new Map(roles.filter(r => r.patch.name).map(r => [r.role.id, r.patch.name]));
  const names = [...guild.roles.cache.values()].map(r => renamed.get(r.id) || r.name);
  for (const name of renamed.values()) if (names.filter(n => n === name).length > 1) throw new Error(`Deux rôles s'appelleraient « ${name} ».`);
  const groups = p.groups ? validateArrange(guild, p) : [];
  if (groups.some(g => g.separator || g.roles.some(r => r.color !== null))) throw new Error('Ici, les groupes ne servent qu\'à l\'ordre : ni séparateur, ni couleur.');
  if (!roles.length && !groups.length) throw new Error('Rien à changer.');
  return { roles, groups };
}

function summarizeStyle(guild, p) {
  const { roles, groups } = validateStyle(guild, p);
  const pick = key => roles.filter(r => r.patch[key] !== undefined);
  const lines = [`Serveur : ${guild.name}`];
  if (pick('name').length) lines.push(`• Renommer ${pick('name').length} rôle(s) : ${pick('name').map(r => `${r.role.name} → ${r.patch.name}`).join(' ; ')}`);
  if (pick('color').length) lines.push(`• Nouvelle couleur pour ${pick('color').length} rôle(s) : ${pick('color').map(r => `${r.role.name} ${hex(r.patch.color)}`).join(' ; ')}`);
  for (const [value, label] of [[false, 'Ne plus afficher à part dans la liste des membres'], [true, 'Afficher à part dans la liste des membres']]) {
    const list = pick('hoist').filter(r => r.patch.hoist === value);
    if (list.length) lines.push(`• ${label} : ${list.map(r => r.role.name).join(', ')}`);
  }
  for (const g of groups) lines.push(`• Sous « ${g.anchor.name} » : ${g.roles.map(x => x.role.name).join(', ')}`);
  lines.push('• Aucune permission modifiée, chacun garde ses rôles. Sauvegarde automatique.');
  const text = lines.join('\n');
  if (text.length > LIMIT) throw new Error(`Demande trop longue pour être affichée en entier (${text.length} caractères) : fais-la en plusieurs fois.`);
  return text;
}

async function applyStyle(guild, p, reason) {
  const { roles, groups } = validateStyle(guild, p);
  const data = {
    roles: roles.map(({ role, patch }) => ({ id: role.id, ...(patch.name !== undefined ? { name: role.name } : {}), ...(patch.color !== undefined ? { color: role.color || 0 } : {}), ...(patch.hoist !== undefined ? { hoist: Boolean(role.hoist) } : {}) }))
  };
  const id = Number(db.prepare('INSERT INTO role_backups_style (guild_id, created_at, data_json) VALUES (?, ?, ?)').run(guild.id, Date.now(), JSON.stringify(data)).lastInsertRowid);
  if (groups.length) await arrangeRoles(guild, { groups: p.groups }, reason);
  let done = 0;
  for (const { role, patch } of roles) {
    try { await role.edit({ ...patch, reason }); done++; } catch (error) { throw new Error(`${done} rôle(s) réglé(s) sur ${roles.length}, puis échec sur « ${role.name} » : ${error.message} (sauvegarde de présentation n° ${id})`); }
  }
  return { id: String(id), name: `${done} rôle(s) réglé(s)${groups.length ? ', ordre appliqué' : ''}, sauvegarde de présentation n° ${id}` };
}

const listStyleBackups = guildId => db.prepare('SELECT id, created_at, restored_at FROM role_backups_style WHERE guild_id = ? ORDER BY id DESC LIMIT 20').all(guildId);

function readStyleBackup(guild, p) {
  const row = db.prepare('SELECT * FROM role_backups_style WHERE id = ? AND guild_id = ?').get(Number(p.backupId), guild.id);
  if (!row) throw new Error('Sauvegarde de présentation introuvable.');
  if (row.restored_at) throw new Error('Cette sauvegarde a déjà été rétablie.');
  const roles = JSON.parse(row.data_json).roles.filter(r => guild.roles.cache.has(r.id));
  if (!roles.length) throw new Error('Rien à rétablir.');
  return { row, roles };
}
const summarizeStyleRestore = (guild, p) => `Serveur : ${guild.name}\n• Remettre l'ancien nom, l'ancienne couleur et l'ancien affichage de ${readStyleBackup(guild, p).roles.length} rôle(s)\n• L'ordre des rôles ne change pas`;
async function restoreStyle(guild, p, reason) {
  const { row, roles } = readStyleBackup(guild, p);
  for (const { id, ...patch } of roles) await editable(guild, id).edit({ ...patch, reason });
  db.prepare('UPDATE role_backups_style SET restored_at = ? WHERE id = ?').run(Date.now(), row.id);
  return { id: String(row.id), name: `Présentation rétablie (sauvegarde n° ${row.id})` };
}

module.exports = { summarizeStyle, applyStyle, listStyleBackups, summarizeStyleRestore, restoreStyle };
