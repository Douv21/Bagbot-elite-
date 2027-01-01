/** Délais entre deux actions : global ou par action, réduits ou supprimés selon le niveau ou un rôle. */
const fs = require('fs');
const path = require('path');
const { PermissionsBitField } = require('discord.js');
const { db, getLeveling, getPermissionsConfig } = require('../../database/db');
const { getFeature } = require('./config');

db.prepare(`CREATE TABLE IF NOT EXISTS action_cooldowns (
  guild_id TEXT NOT NULL, user_id TEXT NOT NULL, action TEXT NOT NULL, used_at INTEGER NOT NULL, PRIMARY KEY (guild_id, user_id, action))`).run();

const DAY = 86400000;
const NSFW = new Set(require('../../data/nsfwActions'));
/** Noms des actions : un fichier par commande. */
const actionNames = () => fs.readdirSync(path.join(__dirname, '../../commands/actions')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3));

/** Meilleure réduction du membre, en %. Elles ne s'additionnent pas. */
function reductionOf(config, level, roleIds) {
  return config.reductions.filter(r => (r.type === 'role' ? roleIds.includes(r.role_id) : level >= r.level))
    .reduce((best, r) => (r.percent > (best?.percent || 0) ? r : best), null);
}
const secondsFor = (config, action) => (Object.hasOwn(config.per_action, action) ? config.per_action[action] : NSFW.has(action) ? config.nsfw_seconds : config.seconds);

function member(guildId, userId, roleIds) {
  const config = getFeature(guildId, 'cooldowns');
  const level = config.reductions.some(r => r.type === 'level') ? getLeveling(guildId, userId).level : 0;
  return { config, level, reduction: reductionOf(config, level, roleIds) };
}

const STAFF_RIGHTS = ['Administrator', 'ManageGuild', 'BanMembers', 'KickMembers', 'ModerateMembers'];
/** Le propriétaire n'attend jamais ; le staff non plus, sauf réglage contraire. Staff : droits de modération ou rôle admin/modérateur du bot. */
function isExempt(interaction) {
  if (interaction.user.id === interaction.guild?.ownerId) return true;
  if (!getFeature(interaction.guildId, 'cooldowns').staff_exempt) return false;
  if (interaction.memberPermissions?.any(STAFF_RIGHTS.map(right => PermissionsBitField.Flags[right]))) return true;
  const config = getPermissionsConfig(interaction.guildId), roles = interaction.member?.roles;
  return [config.admin_role_id, config.modo_role_id].some(id => id && id !== interaction.guildId && (roles?.cache?.has(id) || (Array.isArray(roles) && roles.includes(id))));
}

/**
 * Réserve l'action. Renvoie { until, ... } si le membre doit attendre, sinon { release } pour annuler si l'action échoue.
 * Seule l'heure d'utilisation est notée : un réglage, un niveau ou un rôle qui change compte tout de suite.
 */
function take(guildId, userId, action, roleIds = [], now = Date.now()) {
  const nothing = { until: 0, release() {} };
  if (!getFeature(guildId, 'cooldowns').enabled) return nothing;
  const { config, level, reduction } = member(guildId, userId, roleIds);
  const delay = name => Math.ceil(secondsFor(config, name) * (100 - (reduction?.percent || 0)) / 100) * 1000;
  if (!delay(action)) return nothing;
  const rows = config.shared
    ? db.prepare('SELECT action, used_at FROM action_cooldowns WHERE guild_id = ? AND user_id = ?').all(guildId, userId)
    : db.prepare('SELECT action, used_at FROM action_cooldowns WHERE guild_id = ? AND user_id = ? AND action = ?').all(guildId, userId, action);
  const until = Math.max(0, ...rows.map(r => r.used_at + delay(r.action)));
  if (until > now) return { until, config, level, reduction };
  const before = rows.find(r => r.action === action)?.used_at;
  db.prepare('INSERT INTO action_cooldowns VALUES (?, ?, ?, ?) ON CONFLICT(guild_id, user_id, action) DO UPDATE SET used_at = excluded.used_at').run(guildId, userId, action, now);
  return { until: 0, release() {
    if (before) db.prepare('UPDATE action_cooldowns SET used_at = ? WHERE guild_id = ? AND user_id = ? AND action = ?').run(before, guildId, userId, action);
    else db.prepare('DELETE FROM action_cooldowns WHERE guild_id = ? AND user_id = ? AND action = ?').run(guildId, userId, action);
  } };
}

/** Message privé au membre qui doit patienter. */
function waitMessage(action, { until, config, level, reduction }) {
  const lines = [`⏳ ${config.shared ? 'Tu pourras refaire une action' : `Tu pourras refaire \`/${action}\``} <t:${Math.ceil(until / 1000)}:R>.`];
  if (reduction) lines.push(`✨ Ton attente est déjà réduite de ${reduction.percent} % grâce à ${reduction.type === 'role' ? `ton rôle <@&${reduction.role_id}>` : `ton niveau (${level})`}.`);
  const next = config.reductions.filter(r => r.type === 'level' && r.level > level && r.percent > (reduction?.percent || 0)).sort((a, b) => a.level - b.level)[0];
  if (next) lines.push(`🎯 Au niveau ${next.level} : ${next.percent === 100 ? 'plus aucune attente' : `attente réduite de ${next.percent} %`}.`);
  return lines.join('\n');
}

/** Le délai le plus long possible est d'un jour : au-delà, la ligne ne sert plus. */
const purge = () => db.prepare('DELETE FROM action_cooldowns WHERE used_at < ?').run(Date.now() - DAY);
/** Remet tous les membres à zéro. */
const reset = guildId => db.prepare('DELETE FROM action_cooldowns WHERE guild_id = ?').run(guildId).changes;

module.exports = { take, isExempt, waitMessage, purge, reset, actionNames, reductionOf, secondsFor };
