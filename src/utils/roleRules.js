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

const roleIdsOf = options => (options || []).flatMap(o => String(o.role_id || '').match(/\d{17,20}/g) || []);

/** Menus d'un message de rôles : [{ index, required: [ids], roles: [ids] }]. Le prérequis du message vaut pour tous ses menus. */
function readMenus(record) {
  const { getAutoroleOptions } = require('../database/db');
  let selectors = [];
  try { selectors = JSON.parse(record.selectors_json || '[]') || []; } catch (_) {}
  const base = record.required_role_id ? [record.required_role_id] : [];
  if (selectors.length === 0) {
    return [{ index: 0, required: base, roles: roleIdsOf(getAutoroleOptions(record.message_id)) }];
  }
  return selectors.map((sel, index) => ({
    index,
    required: [...new Set([...base, ...(sel.required_role_id ? [sel.required_role_id] : [])])],
    roles: roleIdsOf(sel.options)
  }));
}

/** ID du rôle prérequis qui manque au membre pour obtenir ces rôles depuis ce menu, ou null. */
function findMissingRequirement(member, roleIds, messageId, selectorIdx = 0) {
  const wanted = roleIds.filter(id => !member.roles.cache.has(id));
  if (wanted.length === 0) return null;
  const { getAutoroleEmbeds } = require('../database/db');
  const record = getAutoroleEmbeds(member.guild.id).find(e => e.message_id === messageId);
  if (!record) return null;
  const menus = readMenus(record);
  const used = menus.find(m => m.index === selectorIdx && wanted.every(id => m.roles.includes(id)));
  // Un bouton n'indique pas toujours son menu : on prend alors tous ceux qui proposent ces rôles
  const candidates = used ? [used] : menus.filter(m => wanted.some(id => m.roles.includes(id)));
  const required = candidates.length > 0 ? candidates.flatMap(m => m.required) : [record.required_role_id].filter(Boolean);
  return required.find(id => !member.roles.cache.has(id)) || null;
}

function missingRequirementMessage(guild, requiredRoleId) {
  const required = guild.roles.cache.get(requiredRoleId)?.name || 'un rôle qui n\'existe plus';
  return `🔒 Pour utiliser ce menu, il faut d'abord avoir le rôle **${required}**.`;
}

/** Quand un membre perd un rôle prérequis, retire les rôles qui en dépendent. */
async function removeDependentRoles(oldMember, newMember) {
  const lost = oldMember.roles.cache.filter(r => !newMember.roles.cache.has(r.id));
  if (lost.size === 0) return [];
  const { getAutoroleEmbeds } = require('../database/db');
  const me = newMember.guild.members.me;
  const menus = getAutoroleEmbeds(newMember.guild.id).flatMap(readMenus);
  const ids = [...new Set(menus
    .filter(m => m.required.some(id => lost.has(id)))
    .flatMap(m => m.roles)
    .filter(id => newMember.roles.cache.has(id)))]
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
