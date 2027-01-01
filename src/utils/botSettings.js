/** Réglages du bot modifiables par le pont MCP : rappel de bump et annonces d'anniversaire. */
const { PermissionFlagsBits, ChannelType } = require('discord.js');
const { getBumpConfig, updateBumpConfig, isModuleEnabled, getAutoThreadChannels, updateAutoThreadChannels, getLevelingConfig, updateLevelingConfig } = require('../database/db');
const birthdays = require('./birthdays');
const { readMenu } = require('./actionPingSetup');
const { validateRoleMenuUpdate, updateRoleMenuMessage } = require('./roleMenuPublisher');
const { validateArrange, arrangeRoles } = require('./roleArranger');

const { FEATURES, getFeature, mergeFeature, saveFeature } = require('./features/config');
const { cleanChannels } = require('./features/images');

const has = (o, k) => o[k] !== undefined;
const ignoredXp = guildId => String(getLevelingConfig(guildId).xp_ignored_channels || '').split(',').map(id => id.trim()).filter(Boolean);

/** Salons ou catégories sans gain : on ajoute ou on retire, sans toucher aux autres déjà réglés. */
function validateLeveling(guild, l) {
  const current = ignoredXp(guild.id), add = l.ignoreAdd || [], remove = l.ignoreRemove || [];
  for (const ids of [add, remove]) if (!Array.isArray(ids) || ids.length > 80 || ids.some(id => !/^\d{17,20}$/.test(id))) throw new Error('Liste de salons invalide.');
  for (const id of add) if (!guild.channels.cache.has(id)) throw new Error('Salon introuvable : ' + id);
  const added = [...new Set(add)].filter(id => !current.includes(id)), removed = [...new Set(remove)].filter(id => current.includes(id) && !add.includes(id));
  if (!added.length && !removed.length) throw new Error('Ces salons sont déjà réglés ainsi.');
  return { added, removed, next: [...current.filter(id => !removed.includes(id)), ...added] };
}

function textChannel(guild, id) {
  const c = guild.channels.cache.get(String(id));
  if (!c || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(c.type)) throw new Error('Salon texte introuvable : ' + id);
  const perms = c.permissionsFor(guild.members.me);
  for (const [n, label] of [['ViewChannel', 'voir'], ['SendMessages', 'écrire'], ['EmbedLinks', 'intégrer des liens']]) if (!perms?.has(PermissionFlagsBits[n])) throw new Error(`Le bot ne peut pas ${label} dans #${c.name}.`);
  return c;
}

/** Rôle « préviens-moi des anniversaires » : créé au besoin, rangé, puis proposé dans un menu. */
async function validateNotify(guild, n) {
  const name = String(n.roleName || '').trim();
  if (!name || name.length > 100) throw new Error('Nom de rôle invalide.');
  if (guild.roles.cache.some(r => r.name === name)) throw new Error(`Le rôle « ${name} » existe déjà.`);
  const spare = [...guild.roles.cache.values()].find(r => !r.managed && r.id !== guild.id && r.id !== n.afterRoleId && BigInt(r.permissions.bitfield) === 0n && r.position < guild.members.me.roles.highest.position);
  validateArrange(guild, { groups: [{ afterRoleId: n.afterRoleId, roles: [{ roleId: spare?.id }] }] });
  if (!n.menu || typeof n.menu.label !== 'string' || !n.menu.label.trim() || n.menu.label.length > 80 || String(n.menu.description || '').length > 100) throw new Error('Choix de menu invalide.');
  // Le rôle n'existe pas encore : le reste du menu est vérifié sans lui
  const { payload } = readMenu(guild, n.menu, null);
  payload.selectors.forEach(s => { s.options = s.options.filter(o => o.role_id); });
  if (payload.selectors.find(s => s.placeholder === n.menu.placeholder).options.length >= 25) throw new Error('Ce menu a déjà 25 choix.');
  const menu = await validateRoleMenuUpdate(guild, payload);
  return { name, menu, anchor: guild.roles.cache.get(String(n.afterRoleId)) };
}

async function validate(guild, p) {
  if (!p.bump && !p.birthdays && !p.features && !p.imageChannels && !p.leveling) throw new Error('Aucun réglage demandé.');
  const out = {};
  if (p.bump) {
    const channel = textChannel(guild, p.bump.channelId), role = guild.roles.cache.get(String(p.bump.roleId));
    if (!role || role.id === guild.id || role.managed) throw new Error('Rôle à mentionner introuvable.');
    if (!role.mentionable && !channel.permissionsFor(guild.members.me).has(PermissionFlagsBits.MentionEveryone)) throw new Error(`Le bot ne peut pas mentionner ${role.name}.`);
    out.bump = { channel, role };
  }
  if (p.birthdays) {
    const b = p.birthdays, current = birthdays.getConfig(guild.id);
    const channel = textChannel(guild, b.channelId);
    const hour = has(b, 'hour') ? b.hour : current.hour;
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new Error('Heure invalide.');
    for (const [k, max] of [['title', 200], ['message', 1500]]) if (has(b, k) && (typeof b[k] !== 'string' || !b[k].trim() || b[k].length > max)) throw new Error(`Texte « ${k} » invalide.`);
    if (has(b, 'ping') && typeof b.ping !== 'boolean') throw new Error('ping invalide.');
    out.birthdays = { channel, notify: b.notify ? await validateNotify(guild, b.notify) : null, config: { ...current, channel_id: channel.id, hour, title: b.title ?? current.title, message: b.message ?? current.message, ping: b.ping ?? Boolean(current.ping) } };
  }
  if (p.features) {
    out.features = Object.entries(p.features).map(([name, changes]) => {
      if (!Object.hasOwn(FEATURES, name)) throw new Error('Fonction inconnue : ' + name);
      const next = mergeFeature(guild.id, name, changes);
      for (const f of FEATURES[name].fields) {
        if (!f.key || !has(changes, f.key)) continue;
        const value = next[f.key];
        if (f.type === 'channel' && value) textChannel(guild, value);
        if (f.type === 'voices') for (const id of value) if (guild.channels.cache.get(id)?.type !== ChannelType.GuildVoice) throw new Error('Salon vocal introuvable : ' + id);
        if (f.type === 'channels') for (const id of value) if (!guild.channels.cache.has(id)) throw new Error('Salon introuvable : ' + id);
        for (const id of f.type === 'role' ? [value].filter(Boolean) : f.type === 'roles' ? value : f.type === 'reductions' ? value.filter(r => r.type === 'role').map(r => r.role_id) : []) if (id === guild.id || !guild.roles.cache.has(id)) throw new Error('Rôle introuvable : ' + id);
      }
      return { name, changes, next };
    });
  }
  if (p.leveling) out.leveling = validateLeveling(guild, p.leveling);
  if (p.imageChannels) {
    out.images = cleanChannels(p.imageChannels);
    out.images.forEach(c => textChannel(guild, c.channel_id));
  }
  return out;
}

/** Valeur lisible d'un réglage, pour le message d'approbation. */
function shown(guild, field, value) {
  const channel = id => '#' + (guild.channels.cache.get(id)?.name || id), role = id => guild.roles.cache.get(id)?.name || id;
  if (field.type === 'bool') return value ? 'oui' : 'non';
  if (field.type === 'channel') return value ? channel(value) : 'aucun';
  if (field.type === 'role') return value ? role(value) : 'aucun';
  if (field.type === 'channels' || field.type === 'voices') return value.map(channel).join(', ') || 'aucun';
  if (field.type === 'roles') return value.map(role).join(', ') || 'aucun';
  if (field.type === 'select') return field.options.find(([k]) => k === value)[1];
  if (field.type === 'delays') return Object.entries(value).map(([name, s]) => `/${name} ${s} ${field.unit}`).join(', ') || 'aucun réglage particulier';
  if (field.type === 'reductions') return value.map(r => `${r.type === 'role' ? role(r.role_id) : `niveau ${r.level}`} −${r.percent} %`).join(', ') || 'aucune';
  return String(value) || 'vide';
}

async function summarizeBotSettings(guild, p) {
  const u = await validate(guild, p), lines = [`Serveur : ${guild.name}`];
  if (u.bump) lines.push(`• Rappel de bump : envoyé dans #${u.bump.channel.name}, avec le ping de ${u.bump.role.name}, 2 heures après chaque bump`);
  if (u.birthdays) lines.push(`• Anniversaires : annoncés dans #${u.birthdays.channel.name} à ${u.birthdays.config.hour} h${u.birthdays.config.ping ? ', avec le ping de la personne' : ', sans ping'}`, `• Titre : ${u.birthdays.config.title}`, `• Message : ${u.birthdays.config.message}`);
  const n = u.birthdays?.notify;
  if (n) lines.push(`• Créer le rôle « ${n.name} », sans permission, sous « ${n.anchor.name} » : il sera mentionné à chaque anniversaire`, `• Ajouter le choix « ${p.birthdays.notify.menu.label} » au menu « ${p.birthdays.notify.menu.placeholder} » dans #${n.menu.channel.name} et dans /roles`);
  for (const f of u.features || []) lines.push(`• ${FEATURES[f.name].label}`, ...FEATURES[f.name].fields.filter(x => x.key && has(f.changes, x.key)).map(x => `   – ${x.label} : ${shown(guild, x, f.next[x.key])}`));
  if (u.leveling) {
    const names = ids => ids.map(id => { const c = guild.channels.cache.get(id); return !c ? id : c.type === ChannelType.GuildCategory ? `toute la catégorie « ${c.name} »` : `#${c.name}`; }).join(', ');
    if (u.leveling.added.length) lines.push(`• Plus de gains (XP, pièces et karma des messages) dans : ${names(u.leveling.added)}`);
    if (u.leveling.removed.length) lines.push(`• Gains rétablis dans : ${names(u.leveling.removed)}`);
  }
  if (u.images) {
    lines.push('• Salons images et fils automatiques (remplace la liste actuelle) :');
    for (const c of u.images) lines.push(`   – #${guild.channels.cache.get(c.channel_id).name} : ${c.image_only ? (c.allow_video ? 'images et vidéos seulement' : 'images seulement') : 'tous les messages'}, ${c.create_thread ? 'avec un fil' : 'sans fil'}`);
  }
  const text = lines.join('\n');
  if (text.length > 1700) throw new Error('Demande trop longue pour être affichée en entier : fais-la en plusieurs fois.');
  return text;
}

async function applyBotSettings(guild, p, reason) {
  const u = await validate(guild, p), n = u.birthdays?.notify;
  if (n) {
    const role = await guild.roles.create({ name: n.name, permissions: [], mentionable: false, hoist: false, reason });
    try {
      await arrangeRoles(guild, { groups: [{ afterRoleId: p.birthdays.notify.afterRoleId, roles: [{ roleId: role.id }] }] }, reason);
      await updateRoleMenuMessage(guild, readMenu(guild, p.birthdays.notify.menu, role.id).payload);
    } catch (error) {
      const clean = await role.delete('Annulation').then(() => true, () => false);
      throw new Error(error.message + (clean ? ' Rien n\'a été changé.' : ' Le rôle créé est à supprimer à la main.'));
    }
    u.birthdays.config.notify_role_id = role.id;
  }
  if (u.bump) updateBumpConfig(guild.id, u.bump.channel.id, u.bump.role.id);
  if (u.birthdays) birthdays.saveConfig(guild.id, u.birthdays.config);
  for (const f of u.features || []) saveFeature(guild.id, f.name, f.changes);
  if (u.leveling) updateLevelingConfig(guild.id, { xp_ignored_channels: u.leveling.next.join(',') });
  if (u.images) updateAutoThreadChannels(guild.id, u.images);
  return { id: guild.id, name: 'Réglé : ' + [u.bump && 'rappel de bump', u.birthdays && 'anniversaires', ...(u.features || []).map(f => FEATURES[f.name].label), u.leveling && 'salons sans gains', u.images && 'salons images'].filter(Boolean).join(', ') };
}

/** Réglages actuels, visibles dans bagbot_get_server. */
function readBotSettings(guild) {
  const bump = getBumpConfig(guild.id), b = birthdays.getConfig(guild.id);
  return {
    logs: require('./logSetup').readLogs(guild.id),
    features: Object.fromEntries(Object.keys(FEATURES).map(name => [name, getFeature(guild.id, name)])),
    imageChannels: getAutoThreadChannels(guild.id),
    leveling: { ignoredChannelIds: ignoredXp(guild.id) },
    bump: { channelId: bump.reminder_channel, roleId: bump.reminder_role },
    birthdays: { enabled: isModuleEnabled(guild.id, 'birthdays'), channelId: b.channel_id, roleId: b.role_id, notifyRoleId: b.notify_role_id, hour: b.hour, ping: Boolean(b.ping), title: b.title, message: b.message, saved: birthdays.getBirthdays(guild.id).length }
  };
}

module.exports = { summarizeBotSettings, applyBotSettings, readBotSettings };
