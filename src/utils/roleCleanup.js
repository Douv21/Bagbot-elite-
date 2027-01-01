/** Ménage des rôles (pont MCP) : à quoi sert chaque rôle, suppression groupée avec sauvegarde, et rétablissement. */
const { PermissionFlagsBits, PermissionsBitField } = require('discord.js');
const { db } = require('../database/db');
const { loadMembers } = require('./gatedAccess');
const { SEPARATOR } = require('./roleRules');

db.prepare(`CREATE TABLE IF NOT EXISTS role_backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, created_at INTEGER NOT NULL, restored_at INTEGER, roles_json TEXT NOT NULL)`).run();

const LABELS = {
  level_rewards: 'récompense de niveau', autorole_embeds: 'menu de rôles', autoroles_on_join: 'donné à l\'arrivée', autoroles_on_role: 'rôle automatique', gated_access: 'accès géré par le bot', direct_access: 'accès géré par le bot',
  ticket_options: 'tickets', permissions_config: 'réglages d\'accès au bot', command_permissions: 'droits des commandes', shop: 'boutique', shop_config: 'boutique', role_boosters: 'bonus par rôle', role_themes: 'thème de carte',
  tribunal_config: 'tribunal', quarantine_config: 'quarantaine', star_config: 'star de la semaine', bump_config: 'rappel de bump', birthday_config: 'anniversaire', action_ping_config: 'sans ping d\'action',
  welcome_leave: 'arrivées et départs', boost_config: 'boosts', automod_config: 'auto-modération', confessions: 'confessions', game_config: 'mot caché', event_drop_config: 'drops d\'événement', counting_channels: 'comptage',
  quests: 'quêtes', custom_commands: 'commande perso', recurring_embeds: 'message programmé', invite_config: 'invitations', leveling_config: 'niveaux', temporary_roles: 'rôle temporaire en cours', word_reactions: 'réaction aux mots', karma_config: 'karma', private_suites: 'suites privées'
};
// Données de membres, historiques et sauvegardes : citer un rôle n'y veut pas dire qu'il sert encore
const IGNORED = /^(role_backups|server_structure_backups|known_|economy|leveling$|leveling_avant|saved_user|quarantined_users|confession_messages|pending_|sondage_responses|warnings|user_|inventory|voice_xp|member_|invite_tracking|star_history|star_weekly|action_phrase|counting_stats|birthday_roles|birthdays|age_ver|active_tickets|bump_reminders|.*_backup|.*_temp)/;

const opensChannel = (guild, roleId) => [...guild.channels.cache.values()].some(c => c.permissionOverwrites?.cache.get(roleId)?.allow.has(PermissionFlagsBits.ViewChannel));

/** Rôles cités dans les réglages du bot pour ce serveur. */
function configuredRoles(guild) {
  const found = new Map();
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) {
    if (IGNORED.test(name) || !db.prepare(`PRAGMA table_info("${name}")`).all().some(c => c.name === 'guild_id')) continue;
    for (const row of db.prepare(`SELECT * FROM "${name}" WHERE guild_id = ?`).all(guild.id)) {
      // Un rôle d'accès qui n'ouvre plus aucun salon ne sert plus, même si sa règle existe encore
      if (name === 'gated_access' && !opensChannel(guild, row.access_role_id)) continue;
      for (const [column, value] of Object.entries(row)) {
        // Un rôle qui en déclenche un autre n'est pas indispensable : sa règle disparaît avec lui
        if (column === 'guild_id' || (name === 'autoroles_on_role' && column === 'trigger_role_id')) continue;
        for (const id of String(value ?? '').match(/\d{17,20}/g) || []) {
          if (!guild.roles.cache.has(id) || id === guild.id) continue;
          if (!found.has(id)) found.set(id, new Set());
          found.get(id).add(LABELS[name] || name);
        }
      }
    }
  }
  // Les rôles des boutons sont dans une table sans identifiant de serveur
  for (const { role_id: value } of db.prepare('SELECT o.role_id FROM autorole_options o JOIN autorole_embeds e ON e.message_id = o.message_id WHERE e.guild_id = ?').all(guild.id)) {
    for (const id of String(value ?? '').match(/\d{17,20}/g) || []) {
      if (guild.roles.cache.has(id)) found.set(id, (found.get(id) || new Set()).add(LABELS.autorole_embeds));
    }
  }
  return found;
}

/** Rôles donnés par le bouton « Certifié » des tickets : réservés aux adultes vérifiés. */
function certifiedRoles(guild) {
  const ids = db.prepare('SELECT certify_roles_add FROM ticket_options WHERE guild_id = ?').all(guild.id).flatMap(o => String(o.certify_roles_add || '').match(/\d{17,20}/g) || []);
  return [...new Set(ids)].filter(id => guild.roles.cache.has(id));
}

async function roleUsage(guild) {
  const members = [...(await loadMembers(guild)).values()];
  const configured = configuredRoles(guild), certified = certifiedRoles(guild);
  return [...guild.roles.cache.values()].filter(r => r.id !== guild.id).sort((a, b) => b.position - a.position).map(r => ({
    id: r.id, name: r.name, managed: Boolean(r.managed),
    people: members.filter(m => !m.user.bot && m.roles.cache.has(r.id)).length,
    bots: members.filter(m => m.user.bot && m.roles.cache.has(r.id)).length,
    ...(certified.length ? { notCertified: members.filter(m => !m.user.bot && m.roles.cache.has(r.id) && !certified.some(id => m.roles.cache.has(id))).length } : {}),
    usedBy: [...(configured.get(r.id) || [])],
    opens: [...guild.channels.cache.values()].filter(c => c.permissionOverwrites?.cache.get(r.id)?.allow.has(PermissionFlagsBits.ViewChannel)).map(c => c.name)
  }));
}

/** Séparateur sans aucun droit, qui ne sert qu'à sa propre règle automatique : la règle peut partir avec lui. */
const isLooseSeparator = (role, usage) => SEPARATOR.test(role.name) && role.permissions.bitfield === 0n && !usage.opens.length && usage.usedBy.every(use => use === LABELS.autoroles_on_role);

async function validateRoleDeletion(guild, p) {
  const me = guild.members.me;
  if (!me?.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('Permission manquante pour le bot : Gérer les rôles');
  const ids = [...new Set((Array.isArray(p.roleIds) ? p.roleIds : []).map(String))];
  if (!ids.length || ids.length > 40) throw new Error('Entre 1 et 40 rôles attendus.');
  const usage = new Map((await roleUsage(guild)).map(u => [u.id, u]));
  return ids.map(id => {
    const role = guild.roles.cache.get(id);
    if (!role || role.id === guild.id) throw new Error('Rôle introuvable : ' + id);
    if (role.managed) throw new Error(`« ${role.name} » appartient à un bot ou à Discord : il ne peut pas être supprimé ici.`);
    if (role.position >= me.roles.highest.position) throw new Error(`« ${role.name} » est au-dessus du rôle du bot.`);
    const u = usage.get(id);
    if (u.usedBy.length && !isLooseSeparator(role, u)) throw new Error(`« ${role.name} » sert encore dans le bot (${u.usedBy.join(', ')}) : retirez-le d'abord de ce réglage.`);
    return { role, ...u };
  });
}

async function summarizeRoleDeletion(guild, p) {
  const list = await validateRoleDeletion(guild, p);
  const text = [`Serveur : ${guild.name}`, `• Supprimer ${list.length} rôle(s) :`,
    ...list.map(u => `   – ${u.name} (${u.people} membre(s)${u.opens.length ? `, ouvre ${u.opens.length} salon(s)` : ''})`),
    '• Noms, couleurs, accès et membres sont sauvegardés : le rétablissement reste possible'].join('\n');
  if (text.length > 1700) throw new Error('Trop de rôles pour être relus en message privé : faites-le en deux fois.');
  return text;
}

async function deleteRoles(guild, p, reason) {
  const list = await validateRoleDeletion(guild, p);
  const members = [...(await loadMembers(guild)).values()];
  const saved = list.map(({ role }) => ({
    id: role.id, name: role.name, color: role.color, hoist: role.hoist, mentionable: role.mentionable, permissions: String(role.permissions.bitfield), position: role.position,
    members: members.filter(m => m.roles.cache.has(role.id)).map(m => m.id),
    gives: db.prepare('SELECT target_role_id FROM autoroles_on_role WHERE guild_id = ? AND trigger_role_id = ?').all(guild.id, role.id).map(r => r.target_role_id),
    givenBy: db.prepare('SELECT trigger_role_id FROM autoroles_on_role WHERE guild_id = ? AND target_role_id = ?').all(guild.id, role.id).map(r => r.trigger_role_id),
    channels: [...guild.channels.cache.values()].flatMap(c => { const o = c.permissionOverwrites?.cache.get(role.id); return o ? [{ id: c.id, allow: String(o.allow.bitfield), deny: String(o.deny.bitfield) }] : []; })
  }));
  const backupId = Number(db.prepare('INSERT INTO role_backups (guild_id, created_at, roles_json) VALUES (?, ?, ?)').run(guild.id, Date.now(), JSON.stringify(saved)).lastInsertRowid);
  let done = 0;
  for (const { role } of list) {
    try { await role.delete(reason); done++; db.prepare('DELETE FROM gated_access WHERE guild_id = ? AND access_role_id = ?').run(guild.id, role.id); db.prepare('DELETE FROM autoroles_on_role WHERE guild_id = ? AND (trigger_role_id = ? OR target_role_id = ?)').run(guild.id, role.id, role.id); } catch (error) { throw new Error(`${done} rôle(s) supprimé(s) sur ${list.length}, puis échec sur « ${role.name} » : ${error.message} (sauvegarde n° ${backupId})`); }
  }
  return { id: String(backupId), name: `${done} rôle(s) supprimé(s), sauvegarde n° ${backupId}` };
}

const listRoleBackups = guildId => db.prepare('SELECT id, created_at, restored_at, roles_json FROM role_backups WHERE guild_id = ? ORDER BY id DESC LIMIT 20').all(guildId)
  .map(b => ({ id: b.id, created_at: b.created_at, restored_at: b.restored_at, roles: JSON.parse(b.roles_json).map(r => r.name) }));

function readBackup(guild, p) {
  const row = db.prepare('SELECT * FROM role_backups WHERE id = ? AND guild_id = ?').get(Number(p.backupId), guild.id);
  if (!row) throw new Error('Sauvegarde introuvable.');
  if (row.restored_at) throw new Error('Cette sauvegarde a déjà été rétablie.');
  const names = Array.isArray(p.roleNames) && p.roleNames.length ? new Set(p.roleNames) : null;
  const roles = JSON.parse(row.roles_json).filter(r => (!names || names.has(r.name)) && !guild.roles.cache.has(r.id));
  if (!roles.length) throw new Error('Aucun rôle à rétablir.');
  return { row, roles, partial: Boolean(names) };
}

const summarizeRoleRestore = (guild, p) => {
  const { roles } = readBackup(guild, p);
  return `Serveur : ${guild.name}\n• Recréer ${roles.length} rôle(s) : ${roles.map(r => `${r.name} (${r.members.length})`).join(', ')}\n• Les redonner aux membres qui les avaient et rétablir leurs accès`.slice(0, 1700);
};

async function restoreRoles(guild, p, reason) {
  const { row, roles, partial } = readBackup(guild, p);
  const problems = [];
  for (const saved of [...roles].sort((a, b) => a.position - b.position)) {
    const role = await guild.roles.create({ name: saved.name, color: saved.color, hoist: saved.hoist, mentionable: saved.mentionable, permissions: new PermissionsBitField(BigInt(saved.permissions)), reason });
    const names = bits => Object.entries(PermissionFlagsBits).filter(([, bit]) => (BigInt(bits) & bit) === bit).map(([name]) => name);
    for (const o of saved.channels) {
      const channel = guild.channels.cache.get(o.id);
      if (channel) await channel.permissionOverwrites.edit(role.id, { ...Object.fromEntries(names(o.allow).map(n => [n, true])), ...Object.fromEntries(names(o.deny).map(n => [n, false])) }, { reason }).catch(() => problems.push(`accès de ${saved.name}`));
    }
    for (const id of saved.gives || []) if (guild.roles.cache.has(id)) db.prepare('INSERT OR IGNORE INTO autoroles_on_role (guild_id, trigger_role_id, target_role_id) VALUES (?, ?, ?)').run(guild.id, role.id, id);
    for (const id of saved.givenBy || []) if (guild.roles.cache.has(id)) db.prepare('INSERT OR IGNORE INTO autoroles_on_role (guild_id, trigger_role_id, target_role_id) VALUES (?, ?, ?)').run(guild.id, id, role.id);
    for (const id of saved.members) {
      const member = guild.members.cache.get(id);
      if (member) await member.roles.add(role.id, reason).catch(() => problems.push(`${saved.name} pour ${id}`));
    }
  }
  if (!partial) db.prepare('UPDATE role_backups SET restored_at = ? WHERE id = ?').run(Date.now(), row.id);
  return { id: String(row.id), name: `${roles.length} rôle(s) recréé(s)${problems.length ? `, à vérifier : ${problems.slice(0, 5).join(', ')}` : ''}` };
}

module.exports = { certifiedRoles, roleUsage, listRoleBackups, summarizeRoleDeletion, deleteRoles, summarizeRoleRestore, restoreRoles };
