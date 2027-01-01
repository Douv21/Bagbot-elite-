/** Logs « Configuration » : ce qui est changé dans le dashboard ou par le connecteur IA, sans jamais recopier les valeurs. */
const { EmbedBuilder } = require('discord.js');
const { sendLog } = require('./helpers');

// Du plus précis au plus général
const PAGES = [
  ['config/permissions', 'Accès et permissions du bot'], ['access', 'Accès au dashboard'], ['config/command-permissions', 'Droits des commandes'], ['config/modules', 'Modules activés'],
  ['config/logs', 'Journal d\'activité'], ['config/welcome-leave', 'Arrivées et départs'], ['config/boost', 'Boosts'], ['config/confessions', 'Confessions'], ['config/quarantine', 'Quarantaine'], ['config/tribunal', 'Tribunal'],
  ['config/shop', 'Boutique'], ['config/level', 'Niveaux'], ['config/karma', 'Karma'], ['config/casino', 'Casino'], ['config/game', 'Jeux'], ['config/counting', 'Comptage'], ['config/quests', 'Quêtes'], ['config/action', 'Actions'], ['config/role-boosters', 'Bonus de rôles'],
  ['config/role-themes', 'Thèmes de carte'], ['config/autorole', 'Rôles automatiques et menus'], ['config/tickets', 'Tickets'], ['config/automod', 'Auto-modération'], ['config/invites', 'Invitations'], ['config/bump', 'Rappels de bump'], ['config/member-cleanup', 'Nettoyage des membres'],
  ['config/autothread', 'Fils automatiques'], ['config/unlimited-forums', 'Forums toujours ouverts'], ['config/map', 'Carte des membres'], ['config/ai', 'Assistant IA'], ['config/send', 'Message envoyé depuis le dashboard'], ['config/announce', 'Annonce envoyée depuis le dashboard'],
  ['config/embeds', 'Messages programmés'], ['config/recurring', 'Messages programmés'], ['config/delete-sondage', 'Sondages'], ['config/', 'Réglages'], ['event-drop', 'Drops d\'événement'], ['birthdays', 'Anniversaires'], ['features/starboard', 'Pépites'], ['features/qotd', 'Question du jour'], ['features/giveaways', 'Concours'], ['features/polls', 'Sondages rapides'], ['features/voice', 'Vocal à la demande'], ['features/moderation', 'Contrôle et sérénité'], ['features/cooldowns', 'Délais des actions'], ['features/failures', 'Échecs des actions'], ['backup', 'Sauvegarde du bot'], ['star', 'Stars de la semaine'],
  ['bot/custom-commands', 'Commandes personnalisées'], ['bot/word-reactions', 'Réactions aux mots'], ['bot/server-bot-profile', 'Profil du bot'], ['bot/', 'Profil du bot']
];
/** Page concernée par une route, ou null si ce n'est pas un réglage (connexion, chat, fichiers…). */
function pageOf(route) {
  const path = String(route).toLowerCase().replace(/^\/+/, '').replace(/^api\//, '').split('?')[0];
  return PAGES.find(([prefix]) => path.startsWith(prefix))?.[1] || null;
}
const verbOf = route => (/\/(delete|remove)(\/|$)|delete-/.test(route) ? 'Suppression' : /\/add(\/|$)/.test(route) ? 'Ajout' : 'Modification');

// Un même enregistrement appelle parfois plusieurs routes : une seule ligne par page et par minute
const recent = new Map();
function logDashboardChange(guild, userId, route) {
  const page = pageOf(route);
  if (!page) return false;
  const verb = verbOf(route), key = [guild.id, userId, page, verb].join(':'), now = Date.now();
  if (now - (recent.get(key) || 0) < 60000) return false;
  if (recent.size > 500) recent.clear();
  recent.set(key, now);
  sendLog(guild, 'config', new EmbedBuilder().setTitle('⚙️ Dashboard').setDescription(`**Page :** ${page}\n**Action :** ${verb}\n**Par :** <@${userId}>`).setColor('#E67E22').setTimestamp());
  return true;
}
function logAssistantChange(guild, userId, action, name) {
  sendLog(guild, 'config', new EmbedBuilder().setTitle('🧠 Connecteur IA').setDescription(`**Action :** \`${action}\`${name ? `\n**Résultat :** ${String(name).slice(0, 500)}` : ''}\n**Approuvée par :** <@${userId}>`).setColor('#9B59B6').setTimestamp());
}

module.exports = { pageOf, logDashboardChange, logAssistantChange };
