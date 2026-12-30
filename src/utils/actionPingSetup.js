/** Mise en place du rôle « sans ping d'action » en une approbation (pont MCP) : rôle, réglage, place dans la liste et choix dans un menu. */
const { getNoPingRole, setNoPingRole } = require('./actionPing');
const { validateRoleMenuUpdate, updateRoleMenuMessage } = require('./roleMenuPublisher');
const { validateArrange, arrangeRoles } = require('./roleArranger');

function readMenu(guild, menu, roleId) {
  const { getAutoroleEmbeds } = require('../database/db');
  const record = getAutoroleEmbeds(guild.id).find(e => e.message_id === String(menu.messageId));
  if (!record) throw new Error('Menu de rôles introuvable : ' + menu.messageId);
  const selectors = JSON.parse(record.selectors_json || '[]');
  const selector = selectors.find(s => s.placeholder === menu.placeholder);
  if (!selector) throw new Error(`Le menu « ${menu.placeholder} » n'existe pas dans ce message.`);
  if (roleId && selector.options.some(o => String(o.role_id).split(',').includes(roleId))) throw new Error('Ce rôle est déjà dans le menu.');
  selector.options.push({ label: menu.label, emoji: menu.emoji || '', role_id: roleId, ...(menu.description ? { description: menu.description } : {}) });
  return { record, payload: { messageId: record.message_id, title: record.title, description: record.description || '', color: record.color || '#5865F2', required_role_id: record.required_role_id || undefined, selectors } };
}

async function validateNoPingSetup(guild, p) {
  let role = null;
  if (p.roleId) {
    role = guild.roles.cache.get(String(p.roleId));
    if (!role || role.managed || role.id === guild.id) throw new Error('Rôle invalide.');
  } else {
    if (typeof p.roleName !== 'string' || !p.roleName.trim() || p.roleName.length > 100) throw new Error('Nom de rôle invalide.');
    if (guild.roles.cache.some(r => r.name === p.roleName.trim())) throw new Error(`Le rôle « ${p.roleName} » existe déjà : indiquez son identifiant.`);
    if (p.color !== undefined && !/^#[0-9a-f]{6}$/i.test(p.color)) throw new Error('Couleur invalide (format #RRGGBB).');
  }
  const anchor = p.afterRoleId ? guild.roles.cache.get(String(p.afterRoleId)) : null;
  if (p.afterRoleId) validateArrange(guild, { groups: [{ afterRoleId: p.afterRoleId, roles: [{ roleId: role?.id || [...guild.roles.cache.values()].find(r => !r.managed && r.id !== guild.id && r.id !== p.afterRoleId && BigInt(r.permissions.bitfield) === 0n && r.position < guild.members.me.roles.highest.position)?.id }] }] });
  let menu = null;
  if (p.menu) {
    if (typeof p.menu.label !== 'string' || !p.menu.label.trim() || p.menu.label.length > 80) throw new Error('Libellé invalide.');
    // Le rôle n'existe pas encore : le reste du menu est vérifié avec un rôle déjà proposé
    const { record, payload } = readMenu(guild, p.menu, role?.id || null);
    if (!role) payload.selectors.forEach(s => { s.options = s.options.filter(o => o.role_id); });
    menu = await validateRoleMenuUpdate(guild, payload);
    if (record.selectors_json && JSON.parse(record.selectors_json).find(s => s.placeholder === p.menu.placeholder).options.length >= 25) throw new Error('Ce menu a déjà 25 choix.');
  }
  return { role, anchor, menu };
}

async function summarizeNoPingSetup(guild, p) {
  const u = await validateNoPingSetup(guild, p);
  return [`Serveur : ${guild.name}`,
    u.role ? `• Utiliser le rôle « ${u.role.name} »` : `• Créer le rôle « ${p.roleName.trim()} », sans permission`,
    '• Les membres qui ont ce rôle ne reçoivent plus de notification quand on leur fait une action (leur pseudo reste affiché)',
    u.anchor ? `• Placer ce rôle sous « ${u.anchor.name} »` : null,
    u.menu ? `• Ajouter le choix « ${p.menu.label} » au menu « ${p.menu.placeholder} » dans #${u.menu.channel.name} et dans /roles` : null,
    '• Rien d\'autre ne change'].filter(Boolean).join('\n');
}

async function setupNoPing(guild, p, reason) {
  const u = await validateNoPingSetup(guild, p);
  const previous = getNoPingRole(guild.id);
  let created = null;
  try {
    const role = u.role || (created = await guild.roles.create({ name: p.roleName.trim(), color: p.color, permissions: [], mentionable: false, hoist: false, reason }));
    setNoPingRole(guild.id, role.id);
    if (p.afterRoleId) await arrangeRoles(guild, { groups: [{ afterRoleId: p.afterRoleId, roles: [{ roleId: role.id }] }] }, reason);
    // Le menu en dernier : c'est la seule étape visible par les membres
    if (p.menu) await updateRoleMenuMessage(guild, readMenu(guild, p.menu, role.id).payload);
    return { id: role.id, name: role.name, createdRoles: created ? [{ id: role.id, name: role.name }] : [] };
  } catch (error) {
    setNoPingRole(guild.id, previous);
    const clean = created ? await created.delete('Annulation : ' + reason).then(() => true, () => false) : true;
    throw new Error(error.message + (clean ? ' Tout a été annulé.' : ' Le rôle créé est à supprimer à la main.'));
  }
}

module.exports = { readMenu, summarizeNoPingSetup, setupNoPing };
