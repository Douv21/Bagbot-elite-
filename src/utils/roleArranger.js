/** Range des rôles existants dans la hiérarchie (pont MCP) : une seule approbation, annulation en cas d'échec. */
const { HARMLESS } = require('./ticketPanelPublisher');

const sorted = guild => [...guild.roles.cache.values()].sort((a, b) => a.position - b.position || (BigInt(a.id) < BigInt(b.id) ? 1 : -1));

function validateArrange(guild, p) {
  if (!Array.isArray(p.groups) || p.groups.length === 0 || p.groups.length > 10) throw new Error('Indiquez de 1 à 10 groupes de rôles.');
  const top = guild.members.me.roles.highest.position;
  const seen = new Set();
  const groups = p.groups.map(g => {
    const anchor = guild.roles.cache.get(String(g.afterRoleId || ''));
    if (!anchor || anchor.id === guild.id) throw new Error('Rôle repère introuvable : ' + g.afterRoleId);
    if (anchor.position >= top) throw new Error(`Le rôle « ${anchor.name} » est au-dessus du rôle du bot.`);
    let separator = null;
    if (g.separator !== undefined) {
      if (typeof g.separator !== 'string' || !g.separator.trim() || g.separator.length > 60) throw new Error('Séparateur invalide.');
      separator = g.separator.trim();
      if (guild.roles.cache.some(r => r.name === separator)) throw new Error(`Le séparateur « ${separator} » existe déjà.`);
    }
    if (!Array.isArray(g.roles) || g.roles.length === 0 || g.roles.length > 25) throw new Error('Groupe sans rôle, ou trop grand (25 maximum).');
    const roles = g.roles.map(entry => {
      const role = guild.roles.cache.get(String(entry.roleId || ''));
      if (!role || role.id === guild.id || role.managed) throw new Error('Rôle non modifiable : ' + entry.roleId);
      if (role.position >= top) throw new Error(`Le rôle « ${role.name} » est au-dessus du rôle du bot.`);
      if ((BigInt(role.permissions.bitfield) & ~HARMLESS) !== 0n) throw new Error(`Le rôle « ${role.name} » donne des permissions de gestion : déplacez-le vous-même.`);
      if (seen.has(role.id)) throw new Error(`Le rôle « ${role.name} » est cité deux fois.`);
      seen.add(role.id);
      if (entry.color !== undefined && !/^#[0-9a-f]{6}$/i.test(entry.color)) throw new Error('Couleur invalide (format #RRGGBB).');
      return { role, color: entry.color === undefined ? null : parseInt(entry.color.slice(1), 16) };
    });
    return { anchor, separator, roles };
  });
  if (groups.some(g => seen.has(g.anchor.id))) throw new Error('Un rôle repère ne peut pas être déplacé en même temps.');
  return groups;
}

function summarizeArrange(guild, groups) {
  return [
    `Serveur : ${guild.name}`,
    ...groups.map(g => `• Sous « ${g.anchor.name} »${g.separator ? `, nouveau séparateur « ${g.separator} » puis` : ''} : ${g.roles.map(x => x.role.name).join(', ')}`),
    groups.some(g => g.roles.some(x => x.color !== null)) ? '• Couleurs ajoutées à ces rôles' : null,
    '• Aucun rôle supprimé, aucune permission modifiée, les membres gardent leurs rôles'
  ].filter(Boolean).join('\n').slice(0, 1300);
}

async function arrangeRoles(guild, payload, reason) {
  const groups = validateArrange(guild, payload);
  const before = sorted(guild).map(r => r.id);
  const oldColors = new Map(groups.flatMap(g => g.roles.filter(x => x.color !== null).map(x => [x.role.id, x.role.color || 0])));
  const created = [];
  /**
   * Les positions réelles de Discord ont des trous et des égalités (à égalité, l'identifiant le plus petit est au-dessus),
   * et le bot ne peut pas renuméroter les rôles situés au-dessus du sien. On repart donc de son rôle vers le bas.
   */
  const setOrder = async ids => {
    await guild.roles.fetch();
    const top = guild.members.me.roles.highest;
    const wanted = ids.filter(id => id !== guild.id && guild.roles.cache.has(id));
    const start = wanted.indexOf(top.id);
    if (start < 0) throw new Error('rôle du bot introuvable dans la liste.');
    let above = { id: top.id, position: top.rawPosition };
    const changes = [];
    for (let i = start - 1; i >= 0; i--) {
      const id = wanted[i];
      const highest = BigInt(id) > BigInt(above.id) ? above.position : above.position - 1;
      const position = Math.min(highest, i + 1);
      if (position < 1) throw new Error('pas assez de positions libres sous le rôle du bot.');
      if (guild.roles.cache.get(id).rawPosition !== position) changes.push({ role: id, position });
      above = { id, position };
    }
    if (changes.length) await guild.roles.setPositions(changes);
    await guild.roles.fetch();
    if (sorted(guild).map(r => r.id).filter(id => id !== guild.id).join() !== wanted.join()) throw new Error('Discord n\'a pas appliqué l\'ordre demandé.');
  };
  try {
    for (const g of groups) {
      if (!g.separator) continue;
      g.separatorRole = await guild.roles.create({ name: g.separator, permissions: [], hoist: false, mentionable: false, reason });
      created.push(g.separatorRole);
    }
    const moving = new Set([...created.map(r => r.id), ...groups.flatMap(g => g.roles.map(x => x.role.id))]);
    // Du plus haut au plus bas : chaque groupe se place juste sous son repère, dans l'ordre donné
    const order = [...before].reverse().filter(id => !moving.has(id));
    const byAnchor = new Map();
    for (const g of groups) byAnchor.set(g.anchor.id, [...(byAnchor.get(g.anchor.id) || []), ...(g.separatorRole ? [g.separatorRole.id] : []), ...g.roles.map(x => x.role.id)]);
    await setOrder(order.flatMap(id => [id, ...(byAnchor.get(id) || [])]).reverse());
    for (const { role, color } of groups.flatMap(g => g.roles)) if (color !== null) await role.edit({ color, reason });
  } catch (error) {
    let clean = true;
    for (const role of created) await role.delete('Annulation du rangement').catch(() => { clean = false; });
    for (const [id, color] of oldColors) {
      const role = guild.roles.cache.get(id);
      if (role && (role.color || 0) !== color) await role.edit({ color }).catch(() => { clean = false; });
    }
    await guild.roles.fetch().catch(() => null);
    await setOrder(before).catch(() => { clean = false; });
    throw new Error('Rangement impossible : ' + error.message + (clean ? ' Tout a été annulé.' : ' Annulation incomplète : vérifiez la liste des rôles.'));
  }
  return { id: guild.id, name: 'Rôles rangés', createdRoles: created.map(r => ({ id: r.id, name: r.name })) };
}

module.exports = { validateArrange, summarizeArrange, arrangeRoles };
