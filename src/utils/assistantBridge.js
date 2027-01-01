/**
 * Authenticated assistant bridge for Bagbot.
 * Read access: guild structure, role/channel permissions and command metadata.
 * Write access: narrowly-scoped channel/role operations with explicit confirmation.
 */
const crypto = require('crypto');
const express = require('express');
const { ChannelType, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const { validateRoleMenuChannel, summarizeRoleMenuChannel, publishRoleMenuChannel, validateRoleMenuUpdate, summarizeRoleMenuUpdate, updateRoleMenuMessage, validateRoleMenuPublication, summarizeRoleMenuPublication, publishRoleMenus, summarizeRoleMenuUpdates, updateRoleMenus, listRoleMenus, listOwnTexts, listAllRoleMenus, validateRoleMenuDeletion, summarizeRoleMenuDeletion, deleteRoleMenus } = require('./roleMenuPublisher');
const { validateGatedAccess, summarizeGatedAccess, setupGatedAccess } = require('./gatedAccess');
const { summarizeTicketLook, applyTicketLook, listTickets, validateTicketPanel, summarizeTicketPanel, publishTicketPanel, validateTicketRoles, summarizeTicketRoles, applyTicketRoles } = require('./ticketPanelPublisher');
const { summarizeNoPingSetup, setupNoPing } = require('./actionPingSetup');
const { roleUsage, listRoleBackups, summarizeRoleDeletion, deleteRoles, summarizeRoleRestore, restoreRoles } = require('./roleCleanup');
const { summarizeLeaveChannel, setupLeaveChannel } = require('./leaveChannel');
const { summarizeDirectAccess, setupDirectAccess } = require('./directAccess');
const { summarizeBotSettings, applyBotSettings, readBotSettings } = require('./botSettings');
const { summarizeLogSetup, applyLogSetup } = require('./logSetup');
const { logAssistantChange } = require('./configLog');
const { summarizeStyle, applyStyle, listStyleBackups, summarizeStyleRestore, restoreStyle } = require('./roleStyle');
const { summarizeTopics, applyTopics } = require('./channelTopics');
const { summarizeAutoRoles, applyAutoRoles } = require('./autoRoleRules');
const { summarizePrivateTicket, createPrivateTicket } = require('./privateTickets');
const { summarizeReminder, publishReminder } = require('./rolesReminder');
const { summarizeRoleRights, applyRoleRights, listRightsBackups, summarizeRightsRestore, restoreRights } = require('./roleRights');
const { summarizeOptIn, setupOptIn } = require('./optInChannels');
const { summarizeLayout, applyLayout, restoreBackup, listBackups, getJob } = require('./serverReorg');
const { validateArrange, summarizeArrange, arrangeRoles } = require('./roleArranger');

const SNOWFLAKE = /^\d{17,20}$/;
const SAFE_PERMISSION_NAMES = new Set([
  'ViewChannel', 'SendMessages', 'ReadMessageHistory', 'Connect', 'Speak',
  'AttachFiles', 'EmbedLinks', 'AddReactions', 'UseApplicationCommands',
  'SendMessagesInThreads', 'CreatePublicThreads', 'CreatePrivateThreads'
]);
const CHANNEL_TYPES = {
  text: ChannelType.GuildText,
  voice: ChannelType.GuildVoice,
  category: ChannelType.GuildCategory,
  announcement: ChannelType.GuildAnnouncement,
  forum: ChannelType.GuildForum
};
const pendingChanges = new Map();
const CHANGE_TTL_MS = 5 * 60 * 1000;

function loadTokens() {
  const tokens = new Map();
  const internalToken = process.env.BAGBOT_ASSISTANT_TOKEN || '';
  if (internalToken.length >= 40) tokens.set('internal-mcp', internalToken);
  return tokens;
}

function safeEqual(expected, supplied) {
  if (typeof supplied !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function permissionNames(bitfield) {
  return Object.entries(PermissionFlagsBits)
    .filter(([, bit]) => (BigInt(bitfield) & BigInt(bit)) === BigInt(bit))
    .map(([name]) => name);
}

function cleanSnowflake(value, label) {
  if (typeof value !== 'string' || !SNOWFLAKE.test(value)) throw new Error(label + ' invalide.');
  return value;
}

function validateSafePermissions(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > SAFE_PERMISSION_NAMES.size) {
    throw new Error('Liste de permissions invalide.');
  }
  for (const permission of value) {
    if (!SAFE_PERMISSION_NAMES.has(permission)) throw new Error('Permission non autorisée par le pont IA : ' + permission);
  }
  return value;
}

function createAssistantBridge(client) {
  const router = express.Router();
  const tokens = loadTokens();
  const approverId = process.env.BAGBOT_MCP_APPROVER_ID || '';

  function requireAssistantToken(req, res, next) {
    if (!tokens.size) {
      return res.status(503).json({ success: false, error: 'Assistant bridge not configured.' });
    }
    const match = (req.get('authorization') || '').match(/^Bearer ([^\s]+)$/i);
    if (!match) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const identity = [...tokens.entries()].find(([, token]) => safeEqual(token, match[1]));
    if (!identity) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const requestedClient = req.get('x-bagbot-client') || identity[0];
    req.assistantClient = /^[a-z0-9._-]{1,40}$/i.test(requestedClient) ? requestedClient : identity[0];
    next();
  }

  router.use(requireAssistantToken);

  function getGuild(req, res) {
    const guildId = req.params.guildId || req.body?.guildId;
    if (typeof guildId !== 'string' || !SNOWFLAKE.test(guildId)) {
      res.status(400).json({ success: false, error: 'Invalid guild ID.' });
      return null;
    }
    const guild = client.guilds.cache.get(guildId);
    if (!guild) {
      res.status(404).json({ success: false, error: 'Guild not found or bot not present.' });
      return null;
    }
    return guild;
  }

  function requireBotPermission(guild, permission) {
    const me = guild.members.me;
    if (!me || !me.permissions.has(permission)) throw new Error('Le bot ne possède pas la permission Discord requise : ' + permission);
  }

  function requireManageableRole(guild, roleId) {
    const role = guild.roles.cache.get(cleanSnowflake(roleId, 'roleId'));
    const me = guild.members.me;
    if (!role) throw new Error('Rôle introuvable.');
    if (role.id === guild.id || role.managed) throw new Error('Ce rôle spécial ou géré ne peut pas être modifié.');
    if (!me || role.position >= me.roles.highest.position) throw new Error('Le rôle cible est au-dessus du rôle du bot.');
    requireBotPermission(guild, PermissionFlagsBits.ManageRoles);
    return role;
  }

  function requireManageableChannel(guild, channelId) {
    const channel = guild.channels.cache.get(cleanSnowflake(channelId, 'channelId'));
    if (!channel) throw new Error('Salon introuvable.');
    requireBotPermission(guild, PermissionFlagsBits.ManageChannels);
    return channel;
  }

  async function sendApprovalRequest(change, guild) {
    if (!/^\d{17,20}$/.test(approverId)) throw new Error('BAGBOT_MCP_APPROVER_ID doit contenir votre identifiant Discord.');
    const approver = await client.users.fetch(approverId);
    const summary = change.summary || JSON.stringify({ serveur: guild.name, action: change.action, paramètres: change.payload }, null, 2).slice(0, 1300);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('bagbot_mcp:approve:' + change.id).setLabel('Approuver').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('bagbot_mcp:reject:' + change.id).setLabel('Refuser').setStyle(ButtonStyle.Danger)
    );
    await approver.send({
      content: ['🔐 Demande de modification Discord via Bagbot / ' + change.client,
        'Aucune modification ne sera faite sans votre clic sur Approuver.',
        'Expiration : 5 minutes.', 'Proposition :', summary].join('\n'),
      components: [row]
    });
  }

  // Approval must come from a real Discord interaction by the configured account.
  client.on('interactionCreate', async interaction => {
    if (!interaction.isButton?.()) return;
    const match = interaction.customId.match(/^bagbot_mcp:(approve|reject):([0-9a-f-]{36})$/i);
    if (!match) return;
    if (interaction.user.id !== approverId) {
      return interaction.reply({ content: 'Seul le propriétaire configuré de Bagbot peut approuver cette demande.', ephemeral: true }).catch(() => null);
    }
    const change = pendingChanges.get(match[2]);
    if (!change || change.expiresAt < Date.now()) {
      pendingChanges.delete(match[2]);
      return interaction.update({ content: '⌛ Proposition expirée. Demandez à l’IA de la préparer à nouveau.', components: [] }).catch(() => null);
    }
    if (match[1] === 'approve') {
      change.approved = true;
      return interaction.update({ content: '✅ Proposition approuvée. L’IA peut maintenant exécuter cette opération.', components: [] }).catch(() => null);
    }
    pendingChanges.delete(match[2]);
    return interaction.update({ content: '⛔ Proposition refusée. Aucune modification Discord effectuée.', components: [] }).catch(() => null);
  });


  router.get('/health', (req, res) => {
    res.json({
      success: true,
      connected: client.isReady(),
      bot: client.user ? { id: client.user.id, username: client.user.username } : null,
      guildCount: client.guilds.cache.size,
      capabilities: { read: true, write: process.env.BAGBOT_MCP_WRITE_ENABLED === 'true' },
      client: req.assistantClient
    });
  });

  router.get('/guilds', (req, res) => {
    if (!client.isReady()) return res.status(503).json({ success: false, error: 'Discord client is not ready.' });
    const guilds = client.guilds.cache.map(guild => ({
      id: guild.id, name: guild.name, memberCount: guild.memberCount, ownerId: guild.ownerId
    })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    res.json({ success: true, count: guilds.length, guilds });
  });

  // Rôles donnés automatiquement par le bot : à l'arrivée, ou quand un autre rôle est obtenu
  const listAutoRoles = guild => {
    const { getAutorolesOnJoin, getAutorolesOnRole } = require('../database/db');
    const role = id => ({ id, name: guild.roles.cache.get(id)?.name || 'Rôle supprimé' });
    return {
      onJoin: getAutorolesOnJoin(guild.id).map(r => role(r.role_id)),
      onRole: getAutorolesOnRole(guild.id).map(r => ({ trigger: role(r.trigger_role_id), gives: role(r.target_role_id) }))
    };
  };

  router.get('/guilds/:guildId', async (req, res) => {
    const guild = getGuild(req, res);
    if (!guild) return;
    await Promise.all([
      guild.channels.fetch().catch(() => null),
      guild.roles.fetch().catch(() => null)
    ]);
    const roleMenus = await listAllRoleMenus(guild).catch(() => []);
    const botTexts = await listOwnTexts(guild).catch(() => []);
    const usage = await roleUsage(guild).catch(error => { console.error('[MCP] Usage des rôles :', error.message); return []; });
    const channels = [...guild.channels.cache.values()].map(channel => ({
      id: channel.id,
      name: channel.name || 'Sans nom',
      type: channel.type,
      typeName: Object.entries(ChannelType).find(([, value]) => value === channel.type)?.[0] || 'Unknown',
      parentId: channel.parentId || null,
      position: Number.isFinite(channel.rawPosition) ? channel.rawPosition : null,
      nsfw: Boolean(channel.nsfw),
      topic: channel.topic || null,
      permissionOverwrites: channel.permissionOverwrites?.cache?.map(overwrite => ({
        id: overwrite.id,
        type: overwrite.type,
        allow: permissionNames(overwrite.allow.bitfield),
        deny: permissionNames(overwrite.deny.bitfield)
      })) || []
    })).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const roles = [...guild.roles.cache.values()].map(role => ({
      id: role.id,
      name: role.name,
      color: role.hexColor,
      position: role.position,
      managed: Boolean(role.managed),
      mentionable: Boolean(role.mentionable),
      hoist: Boolean(role.hoist),
      permissions: permissionNames(role.permissions.bitfield)
    })).sort((a, b) => b.position - a.position);
    res.json({
      success: true,
      guild: {
        id: guild.id, name: guild.name, ownerId: guild.ownerId, memberCount: guild.memberCount,
        channelCount: channels.length, roleCount: roles.length, tickets: listTickets(guild), roleMenus, botTexts, autoRoles: listAutoRoles(guild), roleUsage: usage, roleBackups: listRoleBackups(guild.id), rightsBackups: listRightsBackups(guild.id), styleBackups: listStyleBackups(guild.id), botSettings: readBotSettings(guild), reorganisation: { job: getJob(guild.id), backups: listBackups(guild.id) }, channels, roles
      }
    });
  });

  router.get('/guilds/:guildId/commands', (req, res) => {
    const guild = getGuild(req, res);
    if (!guild) return;
    const commands = [...client.commands.values()].map(command => ({
      name: command.data?.name || null,
      description: command.data?.description || '',
      category: command.category || 'other'
    })).filter(command => command.name);
    res.json({ success: true, count: commands.length, commands });
  });

  router.get('/guilds/:guildId/role-menus/:channelId', async (req, res) => {
    const guild = getGuild(req, res);
    if (!guild) return;
    try {
      const menus = await listRoleMenus(guild, cleanSnowflake(req.params.channelId, 'channelId'));
      res.json({ success: true, count: menus.length, menus });
    } catch (error) {
      res.status(400).json({ success: false, error: error.message });
    }
  });

  // Write actions are disabled until explicitly enabled in .env.
  // Every mutation requires a second, exact confirmation string from the caller.
  router.post('/changes/execute', async (req, res) => {
    if (process.env.BAGBOT_MCP_WRITE_ENABLED !== 'true') {
      return res.status(403).json({ success: false, error: 'Écriture désactivée. Définir BAGBOT_MCP_WRITE_ENABLED=true après validation.' });
    }
    const { changeId, confirmation } = req.body || {};
    const change = pendingChanges.get(changeId);
    if (!change || change.expiresAt < Date.now()) {
      pendingChanges.delete(changeId);
      return res.status(404).json({ success: false, error: 'Proposition introuvable ou expirée. Préparez-la à nouveau.' });
    }
    if (change.client !== req.assistantClient) return res.status(403).json({ success: false, error: 'Cette proposition appartient à un autre client IA.' });
    if (!change.approved) return res.status(403).json({ success: false, error: 'En attente de votre approbation dans le message privé Discord de Bagbot.' });
    if (confirmation !== change.confirmation) return res.status(400).json({ success: false, error: 'Confirmation exacte requise.', expectedConfirmation: change.confirmation });
    pendingChanges.delete(changeId);
    try {
      const guild = client.guilds.cache.get(change.guildId);
      if (!guild) throw new Error('Serveur introuvable.');
      const p = change.payload;
      let result;
      if (change.action === 'create_channel') {
        requireBotPermission(guild, PermissionFlagsBits.ManageChannels);
        result = await guild.channels.create({
          name: p.name, type: CHANNEL_TYPES[p.type], parent: p.parentId || undefined,
          topic: p.topic || undefined, nsfw: Boolean(p.nsfw), reason: 'Modification demandée via Bagbot MCP (' + req.assistantClient + ')'
        });
      } else if (change.action === 'update_channel') {
        const channel = requireManageableChannel(guild, p.channelId);
        const patch = {};
        if (p.name !== undefined) patch.name = p.name;
        if (p.topic !== undefined) patch.topic = p.topic;
        if (p.parentId !== undefined) patch.parent = p.parentId || null;
        if (p.position !== undefined) patch.position = p.position;
        if (p.nsfw !== undefined) patch.nsfw = p.nsfw;
        result = await channel.edit({ ...patch, reason: 'Modification demandée via Bagbot MCP (' + req.assistantClient + ')' });
      } else if (change.action === 'delete_channel') {
        const channel = requireManageableChannel(guild, p.channelId);
        await channel.delete('Suppression confirmée via Bagbot MCP (' + req.assistantClient + ')');
        result = { id: p.channelId, deleted: true };
      } else if (change.action === 'create_role') {
        requireBotPermission(guild, PermissionFlagsBits.ManageRoles);
        result = await guild.roles.create({
          name: p.name, color: p.color || undefined, hoist: Boolean(p.hoist),
          mentionable: Boolean(p.mentionable), permissions: validateSafePermissions(p.permissions) || [],
          reason: 'Création demandée via Bagbot MCP (' + req.assistantClient + ')'
        });
      } else if (change.action === 'update_role') {
        const role = requireManageableRole(guild, p.roleId);
        const patch = {};
        if (p.name !== undefined) patch.name = p.name;
        if (p.color !== undefined) patch.color = p.color;
        if (p.hoist !== undefined) patch.hoist = p.hoist;
        if (p.mentionable !== undefined) patch.mentionable = p.mentionable;
        if (p.permissions !== undefined) patch.permissions = validateSafePermissions(p.permissions);
        result = await role.edit({ ...patch, reason: 'Modification demandée via Bagbot MCP (' + req.assistantClient + ')' });
      } else if (change.action === 'set_channel_permissions') {
        const channel = requireManageableChannel(guild, p.channelId);
        const role = guild.roles.cache.get(p.roleId);
        if (!role) throw new Error('Rôle introuvable.');
        const allow = validateSafePermissions(p.allow || []) || [];
        const deny = validateSafePermissions(p.deny || []) || [];
        result = await channel.permissionOverwrites.edit(role, {
          ...Object.fromEntries(allow.map(name => [name, true])),
          ...Object.fromEntries(deny.map(name => [name, false]))
        }, { reason: 'Permissions modifiées via Bagbot MCP (' + req.assistantClient + ')' });
      } else if (change.action === 'create_role_menu_channel') {
        result = await publishRoleMenuChannel(guild, p, 'Menus de rôles demandés via Bagbot MCP (' + req.assistantClient + ')');
      } else if (change.action === 'update_role_menu_message') {
        result = await updateRoleMenuMessage(guild, p);
      } else if (change.action === 'publish_role_menus') {
        result = await publishRoleMenus(guild, p, 'Menus de rôles demandés via Bagbot MCP (' + req.assistantClient + ')');
      } else if (change.action === 'setup_gated_access') {
        result = await setupGatedAccess(guild, p, 'Accès conditionnel demandé via Bagbot MCP (' + req.assistantClient + ')');
      } else if (change.action === 'publish_ticket_panel') {
        result = await publishTicketPanel(guild, client, p);
      } else if (change.action === 'add_private_ticket') {
        result = createPrivateTicket(guild, p);
      } else if (change.action === 'set_ticket_look') {
        await guild.channels.fetch();
        result = await applyTicketLook(guild, client, p);
      } else if (change.action === 'set_ticket_roles') {
        result = applyTicketRoles(guild, p);
      } else if (change.action === 'limit_role_rights') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        result = await applyRoleRights(guild, p, 'Droits des rôles : approuvé');
      } else if (change.action === 'restore_role_rights') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        result = await restoreRights(guild, p, 'Rétablissement des droits approuvé');
      } else if (change.action === 'setup_leave_channel') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        result = await setupLeaveChannel(guild, p, 'Salon des départs approuvé');
      } else if (change.action === 'setup_direct_access') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        result = await setupDirectAccess(guild, p, 'Accès par deux rôles approuvé');
      } else if (change.action === 'set_bot_settings') {
        result = await applyBotSettings(guild, p, 'Réglages du bot approuvés');
      } else if (change.action === 'setup_logs') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        result = await applyLogSetup(guild, p, 'Réglage des logs approuvé');
      } else if (change.action === 'style_roles') {
        await guild.roles.fetch();
        result = await applyStyle(guild, p, 'Présentation des rôles approuvée');
      } else if (change.action === 'restore_role_style') {
        await guild.roles.fetch();
        result = await restoreStyle(guild, p, 'Retour à l\'ancienne présentation approuvé');
      } else if (change.action === 'set_auto_separators') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        result = await applyAutoRoles(guild, p, 'Séparateurs automatiques approuvés');
      } else if (change.action === 'set_channel_topics') {
        await guild.channels.fetch();
        result = await applyTopics(guild, p, 'Descriptions des salons approuvées');
      } else if (change.action === 'publish_roles_reminder') {
        result = await publishReminder(guild, p);
      } else if (change.action === 'delete_roles') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        result = await deleteRoles(guild, p, 'Ménage des rôles approuvé');
      } else if (change.action === 'restore_roles') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        result = await restoreRoles(guild, p, 'Rétablissement approuvé');
      } else if (change.action === 'update_role_menus') {
        result = await updateRoleMenus(guild, p);
      } else if (change.action === 'setup_optin_channels') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        result = await setupOptIn(guild, p, 'Salons à la demande, via Bagbot MCP (' + req.assistantClient + ')');
      } else if (change.action === 'setup_action_no_ping') {
        requireBotPermission(guild, PermissionFlagsBits.ManageRoles);
        result = await setupNoPing(guild, p, 'Rôle sans ping demandé via Bagbot MCP (' + req.assistantClient + ')');
      } else if (change.action === 'reorganize_channels') {
        const started = await applyLayout(guild, approverId, p);
        result = { id: String(started.backupId), name: `Réorganisation lancée (${started.total} étapes), sauvegarde n° ${started.backupId}` };
      } else if (change.action === 'restore_structure') {
        const job = await restoreBackup(guild, approverId, p.backupId);
        result = { id: String(p.backupId), name: `Retour en arrière lancé (${job.total} étapes)` };
      } else if (change.action === 'delete_role_menus') {
        result = await deleteRoleMenus(guild, p);
      } else if (change.action === 'arrange_roles') {
        await guild.roles.fetch();
        result = await arrangeRoles(guild, p, 'Rangement demandé via Bagbot MCP (' + req.assistantClient + ')');
      } else {
        throw new Error('Action non reconnue.');
      }
      try { logAssistantChange(guild, approverId, change.action, result?.name); } catch (_) { /* le log ne doit pas faire échouer la demande */ }
      console.log('[Bagbot MCP WRITE]', JSON.stringify({
        client: req.assistantClient, action: change.action, guildId: change.guildId,
        payload: change.payload, at: new Date().toISOString()
      }));
      res.json({ success: true, action: change.action, guildId: change.guildId, result: {
        id: result?.id || p.channelId || p.roleId || null,
        name: result?.name || null,
        deleted: Boolean(result?.deleted),
        ...(result?.messageIds ? { messageIds: result.messageIds, createdRoles: result.createdRoles } : {})
      } });
    } catch (error) {
      res.status(400).json({ success: false, error: error.message || 'Échec de la modification Discord.' });
    }
  });

  router.post('/changes/prepare', async (req, res) => {
    const now = Date.now();
    for (const [id, item] of pendingChanges) if (item.expiresAt < now) pendingChanges.delete(id);
    if (process.env.BAGBOT_MCP_WRITE_ENABLED !== 'true') {
      return res.status(403).json({ success: false, error: 'Écriture désactivée. Définir BAGBOT_MCP_WRITE_ENABLED=true après validation.' });
    }
    try {
      const { guildId, action, payload = {} } = req.body || {};
      if (typeof guildId !== 'string' || !SNOWFLAKE.test(guildId)) throw new Error('Identifiant de serveur invalide.');
      const guild = client.guilds.cache.get(guildId);
      if (!guild) throw new Error('Serveur introuvable.');
      const p = { ...payload };
      let summary = null;
      const requiredString = (key, max) => {
        if (typeof p[key] !== 'string' || !p[key].trim() || p[key].length > max) throw new Error('Champ ' + key + ' invalide.');
        p[key] = p[key].trim();
      };
      if (action === 'create_channel') {
        requiredString('name', 90);
        if (!Object.prototype.hasOwnProperty.call(CHANNEL_TYPES, p.type)) throw new Error('Type de salon non autorisé.');
        if (p.parentId) cleanSnowflake(p.parentId, 'parentId');
        if (p.parentId && !guild.channels.cache.has(p.parentId)) throw new Error('Catégorie parente introuvable.');
        if (p.topic !== undefined && (typeof p.topic !== 'string' || p.topic.length > 1024)) throw new Error('Sujet invalide.');
        if (p.nsfw !== undefined && typeof p.nsfw !== 'boolean') throw new Error('nsfw invalide.');
      } else if (action === 'update_channel') {
        cleanSnowflake(p.channelId, 'channelId');
        if (!guild.channels.cache.has(p.channelId)) throw new Error('Salon introuvable.');
        if (p.name !== undefined) requiredString('name', 90);
        if (p.topic !== undefined && p.topic !== null && (typeof p.topic !== 'string' || p.topic.length > 1024)) throw new Error('Sujet invalide.');
        if (p.parentId) cleanSnowflake(p.parentId, 'parentId');
        if (p.position !== undefined && (!Number.isInteger(p.position) || p.position < 0)) throw new Error('Position invalide.');
        if (p.nsfw !== undefined && typeof p.nsfw !== 'boolean') throw new Error('nsfw invalide.');
      } else if (action === 'delete_channel') {
        cleanSnowflake(p.channelId, 'channelId');
        if (!guild.channels.cache.has(p.channelId)) throw new Error('Salon introuvable.');
        if (p.confirmDelete !== 'SUPPRIMER LE SALON') throw new Error('La suppression exige confirmDelete="SUPPRIMER LE SALON".');
      } else if (action === 'create_role') {
        requiredString('name', 100);
        validateSafePermissions(p.permissions);
        if (p.color !== undefined && (typeof p.color !== 'string' || !/^#?[0-9a-f]{6}$/i.test(p.color))) throw new Error('Couleur invalide (format hexadécimal attendu).');
        if (p.hoist !== undefined && typeof p.hoist !== 'boolean') throw new Error('hoist invalide.');
        if (p.mentionable !== undefined && typeof p.mentionable !== 'boolean') throw new Error('mentionable invalide.');
      } else if (action === 'update_role') {
        cleanSnowflake(p.roleId, 'roleId');
        const role = guild.roles.cache.get(p.roleId);
        if (!role || role.managed || role.id === guild.id) throw new Error('Rôle non modifiable.');
        if (p.name !== undefined) requiredString('name', 100);
        if (p.permissions !== undefined) validateSafePermissions(p.permissions);
        if (p.color !== undefined && (typeof p.color !== 'string' || !/^#?[0-9a-f]{6}$/i.test(p.color))) throw new Error('Couleur invalide (format hexadécimal attendu).');
        if (p.hoist !== undefined && typeof p.hoist !== 'boolean') throw new Error('hoist invalide.');
        if (p.mentionable !== undefined && typeof p.mentionable !== 'boolean') throw new Error('mentionable invalide.');
      } else if (action === 'set_channel_permissions') {
        cleanSnowflake(p.channelId, 'channelId');
        cleanSnowflake(p.roleId, 'roleId');
        if (!guild.channels.cache.has(p.channelId) || !guild.roles.cache.has(p.roleId)) throw new Error('Salon ou rôle introuvable.');
        validateSafePermissions(p.allow || []);
        validateSafePermissions(p.deny || []);
      } else if (action === 'create_role_menu_channel') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = summarizeRoleMenuChannel(guild, validateRoleMenuChannel(guild, p));
      } else if (action === 'update_role_menu_message') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = summarizeRoleMenuUpdate(guild, await validateRoleMenuUpdate(guild, p));
      } else if (action === 'publish_role_menus') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = summarizeRoleMenuPublication(guild, validateRoleMenuPublication(guild, p));
      } else if (action === 'setup_gated_access') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = summarizeGatedAccess(guild, await validateGatedAccess(guild, p));
      } else if (action === 'publish_ticket_panel') {
        summary = summarizeTicketPanel(guild, validateTicketPanel(guild, p));
      } else if (action === 'add_private_ticket') {
        summary = summarizePrivateTicket(guild, p);
      } else if (action === 'set_ticket_look') {
        summary = summarizeTicketLook(guild, p);
      } else if (action === 'set_ticket_roles') {
        summary = summarizeTicketRoles(guild, validateTicketRoles(guild, p));
      } else if (action === 'limit_role_rights') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = await summarizeRoleRights(guild, p);
      } else if (action === 'restore_role_rights') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = summarizeRightsRestore(guild, p);
      } else if (action === 'setup_leave_channel') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = summarizeLeaveChannel(guild, p);
      } else if (action === 'setup_direct_access') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = await summarizeDirectAccess(guild, p);
      } else if (action === 'set_bot_settings') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = await summarizeBotSettings(guild, p);
      } else if (action === 'setup_logs') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = summarizeLogSetup(guild, p);
      } else if (action === 'style_roles') {
        await guild.roles.fetch();
        summary = summarizeStyle(guild, p);
      } else if (action === 'restore_role_style') {
        await guild.roles.fetch();
        summary = summarizeStyleRestore(guild, p);
      } else if (action === 'set_auto_separators') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = await summarizeAutoRoles(guild, p);
      } else if (action === 'set_channel_topics') {
        await guild.channels.fetch();
        summary = summarizeTopics(guild, p);
      } else if (action === 'publish_roles_reminder') {
        await guild.channels.fetch();
        summary = summarizeReminder(guild, p);
      } else if (action === 'delete_roles') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = await summarizeRoleDeletion(guild, p);
      } else if (action === 'restore_roles') {
        summary = summarizeRoleRestore(guild, p);
      } else if (action === 'update_role_menus') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = await summarizeRoleMenuUpdates(guild, p);
      } else if (action === 'setup_optin_channels') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = await summarizeOptIn(guild, p);
      } else if (action === 'setup_action_no_ping') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = await summarizeNoPingSetup(guild, p);
      } else if (action === 'reorganize_channels') {
        await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
        summary = summarizeLayout(guild, p);
      } else if (action === 'restore_structure') {
        const backup = listBackups(guild.id).find(b => b.id === Number(p.backupId));
        if (!backup) throw new Error('Sauvegarde introuvable.');
        summary = `Serveur : ${guild.name}\n• Rétablir la structure des salons du ${new Date(backup.created_at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })} (« ${backup.label} »)\n• Noms, catégories, ordre et permissions des salons`;
      } else if (action === 'delete_role_menus') {
        summary = summarizeRoleMenuDeletion(guild, await validateRoleMenuDeletion(guild, p));
      } else if (action === 'arrange_roles') {
        await guild.roles.fetch();
        summary = summarizeArrange(guild, validateArrange(guild, p));
      } else {
        throw new Error('Action non autorisée.');
      }
      const changeId = crypto.randomUUID();
      const confirmation = 'CONFIRMER ' + action + ' ' + guildId;
      const change = { id: changeId, client: req.assistantClient, guildId, action, payload: p, summary, confirmation, approved: false, expiresAt: Date.now() + CHANGE_TTL_MS };
      pendingChanges.set(changeId, change);
      try { await sendApprovalRequest(change, guild); } catch (sendError) { pendingChanges.delete(changeId); throw new Error('Impossible d’envoyer la demande d’approbation Discord : ' + sendError.message); }
      const preview = { changeId, guildId, guildName: guild.name, action, payload: p, ...(summary ? { summary } : {}), confirmation, expiresInSeconds: CHANGE_TTL_MS / 1000 };
      res.json({ success: true, preview, note: 'Aucun changement effectué. Appelez /changes/execute uniquement après validation explicite de la proposition.' });
    } catch (error) {
      res.status(400).json({ success: false, error: error.message || 'Proposition invalide.' });
    }
  });


  return router;
}

module.exports = createAssistantBridge;
