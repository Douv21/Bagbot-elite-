/** Types de logs. `fallback` : salon utilisé tant que le type n'a pas encore été réglé (anciennes configurations). */
const CATEGORIES = [
  { key: 'messages', icon: '💬', label: 'Messages', desc: 'Messages supprimés, modifiés, épinglés et suppressions groupées.' },
  { key: 'members', icon: '👥', label: 'Arrivées et départs', desc: 'Arrivées et départs des membres.' },
  { key: 'pseudo', icon: '✍️', label: 'Pseudos', desc: 'Changements de pseudo et de nom d\'utilisateur.' },
  { key: 'roles', icon: '🏷️', label: 'Rôles des membres', desc: 'Rôles donnés ou retirés à un membre.' },
  { key: 'boosts', icon: '🚀', label: 'Boosts', desc: 'Boosts reçus et perdus.', fallback: 'members' },
  { key: 'invites', icon: '🔗', label: 'Invitations', desc: 'Liens d\'invitation créés ou supprimés.', fallback: 'none' },
  { key: 'voice', icon: '🔊', label: 'Vocal', desc: 'Connexions, déconnexions, déplacements et sourdines en vocal.' },
  { key: 'stages', icon: '🎤', label: 'Conférences', desc: 'Conférences lancées, modifiées ou terminées.', fallback: 'none' },
  { key: 'moderation', icon: '🔨', label: 'Modération', desc: 'Bannissements, expulsions, exclusions, avertissements, quarantaine.' },
  { key: 'automod', icon: '🛡️', label: 'Auto-modération', desc: 'Messages bloqués par le bot ou par l\'AutoMod de Discord.', fallback: 'moderation' },
  { key: 'structure', icon: '📁', label: 'Salons', desc: 'Salons créés, modifiés, supprimés et leurs permissions.' },
  { key: 'server_roles', icon: '🎭', label: 'Rôles du serveur', desc: 'Rôles créés, modifiés ou supprimés, avec le détail des permissions.', fallback: 'structure' },
  { key: 'threads', icon: '🧵', label: 'Fils', desc: 'Fils et sujets de forum créés, modifiés ou supprimés.', fallback: 'none' },
  { key: 'emojis', icon: '😀', label: 'Émojis et autocollants', desc: 'Émojis, autocollants et sons ajoutés, modifiés ou supprimés.', fallback: 'none' },
  { key: 'events', icon: '📅', label: 'Événements', desc: 'Événements Discord créés, modifiés ou supprimés.', fallback: 'none' },
  { key: 'config', icon: '⚙️', label: 'Configuration', desc: 'Réglages du serveur, dashboard, connecteur IA, webhooks et bots ajoutés.', fallback: 'none' },
  { key: 'commands', icon: '⌨️', label: 'Commandes slash', desc: 'Commandes du bot utilisées par les membres.', fallback: 'bots' },
  { key: 'bots', icon: '🤖', label: 'Bots', desc: 'Arrivées, rôles et changements qui concernent des bots.' },
  { key: 'economy', icon: '💰', label: 'Transactions', desc: 'Achats, dons, gains et pertes de pièces, regroupés toutes les 5 minutes.', fallback: 'none' },
  { key: 'tickets', icon: '🎫', label: 'Tickets', desc: 'Copie des tickets fermés.' },
  { key: 'confessions', icon: '🤫', label: 'Confessions', desc: 'Auteur des confessions anonymes. À réserver aux administrateurs.' }
];
const BY_KEY = new Map(CATEGORIES.map(c => [c.key, c]));

const EVENT_CATEGORY = {
  messageDelete: 'messages', messageUpdate: 'messages', messageDeleteBulk: 'messages', messagePin: 'messages',
  memberAdd: 'members', memberRemove: 'members', memberUpdate: 'members', boost: 'boosts',
  voiceState: 'voice', channelUpdate: 'structure', roleUpdate: 'server_roles', guildUpdate: 'config',
  confession: 'confessions', roleAdd: 'roles', roleRemove: 'roles'
};
/** Type de log d'un événement : son propre nom s'il en est un, sinon la correspondance ci-dessus. */
const categoryOf = eventType => EVENT_CATEGORY[eventType] || (BY_KEY.has(eventType) ? eventType : null);

/** Contenu qui ne doit pas sortir d'un salon caché à ceux qui lisent les logs. */
const PRIVATE_CATEGORIES = new Set(['messages', 'threads', 'commands']);

/** Salon réglé pour un type de log, ou null s'il est coupé. */
function resolveChannelId(config, category) {
  if (!config?.channel_id) return null;
  if (!config.channel_id.startsWith('{')) return config.channel_id;
  let map;
  try { map = JSON.parse(config.channel_id); } catch (_) { return null; }
  const key = Object.hasOwn(map, category) ? category : BY_KEY.get(category)?.fallback || category;
  return String(config.events || '').split(',').includes(key) ? map[key] || null : null;
}

module.exports = { CATEGORIES, BY_KEY, PRIVATE_CATEGORIES, categoryOf, resolveChannelId };
