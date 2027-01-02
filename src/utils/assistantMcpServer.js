/**
 * Shared MCP tool registration for Bagbot adapters.
 * Exposes guild audit data and two-step, confirmation-gated write operations.
 */
const fetch = require('node-fetch');
const { z } = require('zod');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { getClient } = require('./assistantMcpContext');

const GUILD_ID = /^\d{17,20}$/;
const ACTIONS = [
  'create_channel', 'update_channel', 'delete_channel',
  'create_role', 'update_role', 'set_channel_permissions',
  'create_role_menu_channel', 'update_role_menu_message', 'publish_role_menus',
  'setup_gated_access', 'publish_ticket_panel', 'set_ticket_roles', 'set_ticket_look', 'arrange_roles', 'delete_role_menus', 'reorganize_channels', 'restore_structure', 'setup_action_no_ping', 'update_role_menus', 'setup_optin_channels', 'delete_roles', 'restore_roles', 'limit_role_rights', 'restore_role_rights', 'setup_leave_channel', 'setup_direct_access', 'set_bot_settings', 'setup_logs', 'style_roles', 'restore_role_style', 'set_channel_topics', 'publish_roles_reminder', 'set_auto_separators', 'add_private_ticket'
];

function createAssistantMcpServer() {
  const baseUrl = (process.env.BAGBOT_ASSISTANT_BASE_URL || 'http://127.0.0.1:49605/assistant/v1').replace(/\/+$/, '');
  const token = process.env.BAGBOT_ASSISTANT_TOKEN || '';
  const server = new McpServer({ name: 'bagbot-assistant', version: '2.0.0' });

  async function request(pathname, method = 'GET', payload) {
    if (token.length < 40) throw new Error('BAGBOT_ASSISTANT_TOKEN absent ou trop court (40 caractères minimum).');
    const response = await fetch(baseUrl + pathname, {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json',
        'X-Bagbot-Client': getClient(),
        ...(payload ? { 'Content-Type': 'application/json' } : {})
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      timeout: 60000,
      size: 1024 * 1024
    });
    const body = await response.text();
    let data;
    try { data = JSON.parse(body); }
    catch { throw new Error('La passerelle Bagbot a renvoyé une réponse non JSON (HTTP ' + response.status + ').'); }
    if (!response.ok || data.success === false) {
      throw new Error(data.error || ('Erreur HTTP ' + response.status + ' de la passerelle Bagbot.'));
    }
    return data;
  }

  const result = data => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
  const toolError = error => ({ isError: true, content: [{ type: 'text', text: error.message || 'Erreur de communication avec Bagbot.' }] });

  server.tool('bagbot_health', 'Consulte l’état de connexion de Bagbot, ses capacités et le nombre de serveurs Discord.', {},
    async () => { try { return result(await request('/health')); } catch (error) { return toolError(error); } });
  server.tool('bagbot_list_servers', 'Liste les serveurs Discord sur lesquels Bagbot est présent. Lecture seule.', {},
    async () => { try { return result(await request('/guilds')); } catch (error) { return toolError(error); } });
  server.tool('bagbot_get_server', 'Récupère la structure d’un serveur Discord : salons, catégories, rôles, permissions, surcharges de permissions catégories de tickets, menus de rôles publiés (avec les rôles donnés) rôles automatiques et textes publiés par le bot dans les salons d’accueil, ainsi que l’usage de chaque rôle (nombre de membres, réglages du bot). Lecture seule.',
    { guildId: z.string().regex(GUILD_ID, 'Identifiant de serveur Discord invalide.') },
    async ({ guildId }) => { try { return result(await request('/guilds/' + encodeURIComponent(guildId))); } catch (error) { return toolError(error); } });
  server.tool('bagbot_list_commands', 'Liste les commandes Discord chargées par Bagbot pour un serveur. Lecture seule.',
    { guildId: z.string().regex(GUILD_ID, 'Identifiant de serveur Discord invalide.') },
    async ({ guildId }) => { try { return result(await request('/guilds/' + encodeURIComponent(guildId) + '/commands')); } catch (error) { return toolError(error); } });

  server.tool('bagbot_list_role_menus', 'Liste les messages de rôles (menus, boutons, réactions) publiés par des bots dans un salon texte. Lecture seule, sans le contenu des autres messages.',
    { guildId: z.string().regex(GUILD_ID, 'Identifiant de serveur Discord invalide.'), channelId: z.string().regex(GUILD_ID, 'Identifiant de salon invalide.') },
    async ({ guildId, channelId }) => { try { return result(await request('/guilds/' + encodeURIComponent(guildId) + '/role-menus/' + encodeURIComponent(channelId))); } catch (error) { return toolError(error); } });

  server.tool(
    'bagbot_prepare_change',
    'PRÉPARE une modification Discord sans l’exécuter. Présente la proposition à l’utilisateur et attends son accord explicite avant d’appeler bagbot_execute_change. Actions autorisées : créer/modifier/supprimer un salon, créer/modifier un rôle, régler les permissions d’un salon pour un rôle, créer un salon privé (administrateurs uniquement) avec des menus de rôles. Pour create_role_menu_channel, payload = { name, parentId?, nsfw?, messages: [{ title, description?, color?, required_role_id?, selectors: [{ placeholder, type: select|multi_select, mode: normal|add|remove|unique|verify|unique_verify, allow_clear?, options: [{ label, emoji?, role_id | new_role }] }] }] } ; new_role est le nom d’un rôle à créer sans permission. Pour update_role_menu_message (remplace un message de menus existant, sans créer de rôle), payload = { messageId, title, description?, color?, required_role_id?, selectors }. Pour publish_role_menus (ajoute des messages de rôles dans un salon texte existant, sans toucher aux anciens), payload = { channelId, nsfw?: true, messages } ; un message peut aussi être { type: "buttons", options }, une option donner plusieurs rôles (role_ids + new_role, 4 maximum) et le prérequis être un rôle créé dans la même demande (required_role_name) ; roles_command: true reprend le message dans la commande /roles. Pour setup_gated_access (un salon ouvert par un rôle choisi exige aussi un rôle validé par le staff), payload = { channelId, sourceRoleIds, requiredRoleId, accessRoleName }. Pour publish_ticket_panel (bouton d’ouverture de ticket), payload = { channelId, title, description, color?, selectorType?: buttons|select|single_button, optionIds }. Pour set_ticket_roles, payload = { optionId, requiredRoleId?, memberRolesAdd?, memberRolesRemove?, certifyRolesAdd?, certifyRolesRemove? }. Pour reorganize_channels (renommer, déplacer et archiver des salons existants, sauvegarde automatique), payload = { groups: [{ categoryId, name, channels: [{ channelId, name? }] }], archive?: { categoryId, name, staffRoleIds, channels } } ; suivi dans guild.reorganisation. Pour restore_structure, payload = { backupId }. Pour setup_action_no_ping (rôle dont les membres ne sont plus notifiés par les actions), payload = { roleId | roleName, color?, afterRoleId?, menu?: { messageId, placeholder, label, emoji? } }. Dans les menus de rôles, chaque option de selectors accepte description (100 caractères, affichée sous le choix). Pour update_role_menus, payload = { messages: [mêmes champs que update_role_menu_message] }. Pour setup_optin_channels (salons affichés seulement aux membres qui font un choix), payload = { channelIds, requiredRoleId, roleName | roleId (rôle existant), accessRoleName, color?, afterRoleId, menu: { messageId, placeholder, label, emoji?, description? } }. Pour delete_roles (suppression avec sauvegarde, refusée si le bot utilise encore le rôle : voir guild.roleUsage), payload = { roleIds }. Pour restore_roles, payload = { backupId, roleNames? }. Pour limit_role_rights (RETIRER des droits à des rôles, sans jamais en ajouter, et régler des salons ; sauvegarde automatique), payload = { roles: [{ roleId, remove: [droits] }], channels: [{ channelId | channelIds: [..], roleId, allow?, deny?, reset? (retire une autorisation) }], mentionable?: [roleId], botAdminRoleId? (rôle administrateur reconnu par le bot) }. Pour restore_role_rights, payload = { backupId } (voir guild.rightsBackups). Pour setup_logs (où va chaque type de log, voir guild.botSettings.logs), payload = { create?: [{ ref, name, topic?, likeChannelId }], rename?: [{ channelId, name }], channels: { type: channelId, ref ou null pour couper } }. Pour set_bot_settings (réglages du bot, voir guild.botSettings), payload = { bump?: { channelId, roleId }, birthdays?: { channelId, hour?, ping?, title?, message?, notify?: { roleName, afterRoleId, menu: { messageId, placeholder, label, emoji?, description? } } (nouveau rôle prévenu à chaque anniversaire) }, features?: { starboard?, qotd?, giveaways?, polls?, voice?, moderation?, photos?, cooldowns?, failures? } (mêmes clés que guild.botSettings.features, seulement celles à changer), leveling?: { ignoreAdd?: [salons ou catégories sans gain de messages], ignoreRemove?: [..] } (voir guild.botSettings.leveling), imageChannels?: [{ channel_id, image_only?, allow_video?, create_thread?, thread_name?, archive_minutes? }] (remplace toute la liste : reprendre guild.botSettings.imageChannels) }. Pour setup_direct_access (salon visible seulement avec un rôle choisi ET un rôle validé, sans rôle d’accès en plus), payload = { items: [{ channelId, sourceRoleIds, requiredRoleId, replaceAccessRoleId? (ancien rôle d’accès à supprimer) }] }. Pour setup_leave_channel (message quand un membre qui avait un rôle quitte le serveur), payload = { likeChannelId (salon dont on copie la catégorie et les accès), channelId? (salon existant à réutiliser), name, roleId, title, description, footer?, color? } avec {user}, {user.tag}, {server}, {memberCount}. Pour style_roles (noms, couleurs, affichage à part et ordre des rôles, sauvegarde automatique), payload = { roles: [{ roleId, name?, color?, hoist? }], groups?: [{ afterRoleId, roles: [{ roleId }] }] }. Pour restore_role_style, payload = { backupId } (voir guild.styleBackups). Pour add_private_ticket (ticket vu et notifié seulement pour le membre et le propriétaire du serveur, sans copie ni log, ajouté à un panneau à bouton unique), payload = { panelId, categoryId, requiredRoleId, value, label, emoji, menuDescription, description ({user} = pseudo) }. Pour set_auto_separators (séparateur sans aucun droit donné automatiquement à qui a l’un des rôles, et mis tout de suite aux membres concernés ; voir guild.autoRoles.onRole), payload = { rules: [{ giveRoleId, triggerRoleIds: [..] }] }. Pour set_channel_topics (descriptions de salons ; une description existante est conservée sauf replace: true), payload = { items: [{ channelId, topic?, replace?, nsfw?: true }] }. Pour publish_roles_reminder (message avec un bouton qui ouvre les menus de /roles), payload = { channelId, title, description, buttonLabel, color? }. Pour delete_role_menus (suppression définitive de menus de rôles ou de textes sans bouton publiés par le bot), payload = { channelId, messageIds } : voir guild.roleMenus de bagbot_get_server. Pour set_ticket_look (émoji et nom des catégories de tickets, panneaux mis à jour sur place), payload = { items: [{ optionId, emoji?, label?, menuDescription? (texte sous le nom dans le menu, 100 caractères) }] }. Pour arrange_roles (ranger des rôles dans la liste), payload = { groups: [{ afterRoleId, separator?, roles: [{ roleId, color? }] }] } : les rôles se placent juste sous afterRoleId. Les catégories de tickets sont dans guild.tickets de bagbot_get_server. Les permissions dangereuses (Administrateur, gérer le serveur, gérer les rôles/salons, bannir/expulser) sont bloquées.',
    {
      guildId: z.string().regex(GUILD_ID, 'Identifiant de serveur Discord invalide.'),
      action: z.enum(ACTIONS),
      payload: z.record(z.any())
    },
    async ({ guildId, action, payload }) => {
      try { return result(await request('/changes/prepare', 'POST', { guildId, action, payload })); }
      catch (error) { return toolError(error); }
    }
  );

  server.tool(
    'bagbot_execute_change',
    'EXÉCUTE une proposition préparée uniquement après accord explicite de l’utilisateur. Ne jamais inventer la confirmation : reprendre exactement la chaîne fournie par bagbot_prepare_change après validation de l’utilisateur. Les propositions expirent après 5 minutes et sont liées au client IA qui les a préparées.',
    {
      changeId: z.string().uuid(),
      confirmation: z.string().min(10).max(200)
    },
    async ({ changeId, confirmation }) => {
      try { return result(await request('/changes/execute', 'POST', { changeId, confirmation })); }
      catch (error) { return toolError(error); }
    }
  );

  return server;
}
module.exports = { createAssistantMcpServer };
