// Règles des rôles : rôle d'âge, rôles prérequis et option « Aucun » des sélecteurs.
const CLEAR_VALUE = 'autorole_clear';

/** Vrai uniquement pour un rôle d'âge (« 30 - 39 ans », « 50+ », « Majeur »), jamais pour « pansexuel » ou un rôle NSFW. */
function isAgeRole(role) {
  const name = String(role?.name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!name || /▂|━|═|───/.test(name)) return false;
  if (/\bnsfw\b|\bhot\b/.test(name)) return false;
  return /\b\d{2}\s*(?:-|–|—|a)\s*\d{2}\b/.test(name)
    || /\b\d{2}\s*\+/.test(name)
    || /\b\d{2}\s*ans\b/.test(name)
    || /\b(?:age|majeure?|mineure?)\b/.test(name);
}

/** Premier rôle demandé dont le prérequis manque au membre, ou null. Les rôles déjà possédés ne sont pas contrôlés. */
function findMissingRequirement(member, roleIds) {
  const { getRoleRequirements } = require('../database/db');
  const rules = getRoleRequirements(member.guild.id);
  for (const roleId of roleIds) {
    if (member.roles.cache.has(roleId)) continue;
    const rule = rules.find(r => r.role_id === roleId && !member.roles.cache.has(r.required_role_id));
    if (rule) return rule;
  }
  return null;
}

function missingRequirementMessage(guild, rule) {
  const wanted = guild.roles.cache.get(rule.role_id)?.name || 'ce rôle';
  const required = guild.roles.cache.get(rule.required_role_id)?.name || 'un rôle qui n\'existe plus';
  return `🔒 Pour obtenir **${wanted}**, il faut d'abord avoir le rôle **${required}**.`;
}

/** Quand un membre perd un rôle prérequis, retire les rôles qui en dépendent. */
async function removeDependentRoles(oldMember, newMember) {
  const lost = oldMember.roles.cache.filter(r => !newMember.roles.cache.has(r.id));
  if (lost.size === 0) return [];
  const { getRoleRequirements } = require('../database/db');
  const me = newMember.guild.members.me;
  const ids = [...new Set(getRoleRequirements(newMember.guild.id)
    .filter(r => lost.has(r.required_role_id) && newMember.roles.cache.has(r.role_id))
    .map(r => r.role_id))]
    .filter(id => {
      const role = newMember.guild.roles.cache.get(id);
      if (!role || role.managed) return false;
      if (role.position >= me.roles.highest.position) {
        console.warn(`[Rôles prérequis] Impossible de retirer ${role.name} : rôle trop élevé.`);
        return false;
      }
      return true;
    });
  if (ids.length > 0) await newMember.roles.remove(ids, 'Rôle prérequis perdu');
  return ids;
}

module.exports = { CLEAR_VALUE, isAgeRole, findMissingRequirement, missingRequirementMessage, removeDependentRoles };
