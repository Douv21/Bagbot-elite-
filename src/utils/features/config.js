/** Réglages des fonctions d'animation : une seule table, un schéma par fonction (partagé par le dashboard et le pont MCP). */
const { db } = require('../../database/db');

db.prepare(`CREATE TABLE IF NOT EXISTS feature_config (
  guild_id TEXT NOT NULL, feature TEXT NOT NULL, data_json TEXT NOT NULL, PRIMARY KEY (guild_id, feature))`).run();

const STAFF_HELP = 'Le staff (Gérer le serveur ou Exclure temporairement) peut toujours le faire.';
const FEATURES = {
  starboard: {
    label: 'Pépites automatiques',
    fields: [
      { key: 'enabled', type: 'bool', label: 'Activer les pépites', default: false },
      { key: 'channel_id', type: 'channel', label: 'Salon des pépites' },
      { key: 'emoji', type: 'emoji', label: 'Émoji à compter', default: '⭐' },
      { key: 'threshold', type: 'int', label: 'Nombre de réactions nécessaires', min: 1, max: 50, default: 4 },
      { key: 'self_star', type: 'bool', label: 'Compter la réaction de l\'auteur sur son propre message', default: false },
      { key: 'excluded_channels', type: 'channels', label: 'Salons à ignorer', help: 'Déjà ignorés d\'office : les salons 18+, les salons que tout le monde ne voit pas, les confessions et les salons d\'écoute (refuge, safe place, confidences, défouloir).' },
      { key: 'color', type: 'color', label: 'Couleur', default: '#F1C40F' }
    ]
  },
  qotd: {
    label: 'Question du jour',
    fields: [
      { key: 'enabled', type: 'bool', label: 'Publier une question chaque jour', default: false },
      { key: 'channel_id', type: 'channel', label: 'Salon' },
      { key: 'hour', type: 'int', label: 'Heure de publication (heure de Paris)', min: 0, max: 23, default: 10 },
      { key: 'source', type: 'select', label: 'D\'où viennent les questions', default: 'queue_ai', options: [['queue_ai', 'Mes questions d\'abord, puis l\'IA'], ['ai', 'Toujours l\'IA'], ['queue', 'Seulement mes questions']] },
      { key: 'provider', type: 'select', label: 'IA utilisée', default: 'auto', options: [['auto', 'Automatique (Gemini, Groq, puis NVIDIA)'], ['groq', 'Groq'], ['gemini', 'Gemini'], ['nvidia-super', 'NVIDIA Nemotron Super'], ['nvidia-ultra', 'NVIDIA Nemotron Ultra']], help: 'Si l\'IA choisie ne répond pas, une autre prend le relais.' },
      { key: 'theme', type: 'text', label: 'Thèmes souhaités (facultatif)', max: 300, default: '', placeholder: 'souvenirs, voyages, cuisine, vie de couple…' },
      { key: 'title', type: 'text', label: 'Titre du message', max: 100, default: '❓ Question du jour' },
      { key: 'role_id', type: 'role', label: 'Rôle à prévenir (facultatif)' },
      { key: 'thread', type: 'bool', label: 'Ouvrir un fil pour les réponses', default: true },
      { key: 'color', type: 'color', label: 'Couleur', default: '#7F77DD' }
    ]
  },
  giveaways: {
    label: 'Concours',
    fields: [
      { key: 'enabled', type: 'bool', label: 'Activer les concours', default: true },
      { key: 'channel_id', type: 'channel', label: 'Salon par défaut (facultatif)', help: 'Sans salon, le concours est publié là où la commande est utilisée.' },
      { key: 'role_id', type: 'role', label: 'Rôle prévenu à chaque concours (facultatif)' },
      { key: 'manager_roles', type: 'roles', label: 'Rôles qui peuvent lancer un concours', help: STAFF_HELP },
      { key: 'color', type: 'color', label: 'Couleur', default: '#E74C3C' }
    ]
  },
  polls: {
    label: 'Sondages rapides',
    fields: [
      { key: 'enabled', type: 'bool', label: 'Activer les sondages', default: true },
      { key: 'everyone', type: 'bool', label: 'Tous les membres peuvent créer un sondage', default: false },
      { key: 'manager_roles', type: 'roles', label: 'Rôles qui peuvent créer un sondage', help: STAFF_HELP },
      { key: 'color', type: 'color', label: 'Couleur', default: '#3498DB' }
    ]
  },
  voice: {
    label: 'Vocal à la demande',
    fields: [
      { key: 'enabled', type: 'bool', label: 'Activer les vocaux à la demande', default: false },
      { key: 'hub_ids', type: 'voices', label: 'Salons vocaux qui en créent un nouveau', help: 'Rejoindre un de ces salons crée un vocal personnel, avec les mêmes accès. Il est supprimé quand il est vide.' },
      { key: 'name', type: 'text', label: 'Nom des vocaux créés', max: 80, default: '🔊┆{pseudo}', help: '{pseudo} est remplacé par le nom du membre.' },
      { key: 'user_limit', type: 'int', label: 'Nombre de places (0 : illimité)', min: 0, max: 99, default: 0 },
      { key: 'max_channels', type: 'int', label: 'Nombre maximum de vocaux ouverts en même temps', min: 1, max: 30, default: 10 }
    ]
  }
};
// Réglage commun à tout le bot, réservé à son propriétaire
const BACKUP = {
  label: 'Sauvegarde du bot',
  fields: [
    { key: 'enabled', type: 'bool', label: 'Sauvegarder chaque nuit', default: true },
    { key: 'hour', type: 'int', label: 'Heure (heure de Paris)', min: 0, max: 23, default: 4 },
    { key: 'keep', type: 'int', label: 'Nombre de sauvegardes gardées', min: 1, max: 60, default: 7 },
    { key: 'copy_dir', type: 'text', label: 'Second dossier de copie (facultatif)', max: 300, default: '', placeholder: '/mnt/disque-externe/bagbot', help: 'Idéalement sur un autre disque : il protège aussi d\'une panne du disque principal.' }
  ]
};
const GLOBAL = '*';
const schemaOf = feature => {
  const schema = feature === 'backup' ? BACKUP : Object.hasOwn(FEATURES, feature) ? FEATURES[feature] : null;
  if (!schema) throw new Error('Fonction inconnue : ' + feature);
  return schema;
};

const ID = /^\d{17,20}$/;
const LISTS = new Set(['roles', 'channels', 'voices']);
const emptyOf = f => (f.default !== undefined ? f.default : LISTS.has(f.type) ? [] : null);

function clean(field, value) {
  const bad = () => { throw new Error(`« ${field.label} » : valeur invalide.`); };
  switch (field.type) {
    case 'bool': return value === true || value === 1 || value === '1' || value === 'true';
    case 'int': {
      const n = Number(value);
      if (value === '' || value === null || !Number.isInteger(n) || n < field.min || n > field.max) throw new Error(`« ${field.label} » : entre ${field.min} et ${field.max}.`);
      return n;
    }
    case 'channel': case 'role':
      if (!value) return null;
      return ID.test(value) ? value : bad();
    case 'roles': case 'channels': case 'voices':
      if (!Array.isArray(value) || value.length > 50 || value.some(v => !ID.test(v))) bad();
      return [...new Set(value)];
    case 'text': {
      const text = String(value ?? '').trim();
      if (text.length > field.max) throw new Error(`« ${field.label} » : ${field.max} caractères maximum.`);
      return text || field.default || '';
    }
    case 'color': return /^#[0-9a-f]{6}$/i.test(value || '') ? value : bad();
    case 'select': return field.options.some(([k]) => k === value) ? value : bad();
    case 'emoji': {
      const text = String(value || '').trim();
      return /^<a?:\w{2,32}:\d{17,20}>$/.test(text) || (text.length <= 16 && /^\p{Extended_Pictographic}/u.test(text)) ? text : bad();
    }
    default: return bad();
  }
}

function getFeature(guildId, feature) {
  const schema = schemaOf(feature);
  const row = db.prepare('SELECT data_json FROM feature_config WHERE guild_id = ? AND feature = ?').get(feature === 'backup' ? GLOBAL : guildId, feature);
  let saved = {};
  try { saved = JSON.parse(row?.data_json || '{}'); } catch (_) { /* réglage illisible : valeurs par défaut */ }
  return Object.fromEntries(schema.fields.map(f => [f.key, saved[f.key] !== undefined ? saved[f.key] : emptyOf(f)]));
}

/** Réglage complet après modification, sans l'enregistrer. */
function mergeFeature(guildId, feature, changes) {
  const schema = schemaOf(feature), next = getFeature(guildId, feature);
  for (const key of Object.keys(changes || {})) if (!schema.fields.some(f => f.key === key)) throw new Error(`Réglage inconnu : ${key}.`);
  for (const f of schema.fields) if (changes?.[f.key] !== undefined) next[f.key] = clean(f, changes[f.key]);
  if (next.enabled && ['starboard', 'qotd'].includes(feature) && !next.channel_id) throw new Error('Choisissez d\'abord un salon.');
  if (next.enabled && feature === 'voice' && !next.hub_ids.length) throw new Error('Choisissez au moins un salon vocal.');
  return next;
}

function writeFeature(guildId, feature, data) {
  db.prepare('INSERT INTO feature_config (guild_id, feature, data_json) VALUES (?, ?, ?) ON CONFLICT(guild_id, feature) DO UPDATE SET data_json = excluded.data_json')
    .run(feature === 'backup' ? GLOBAL : guildId, feature, JSON.stringify(data));
  return data;
}
function saveFeature(guildId, feature, changes) {
  const before = getFeature(guildId, feature), next = mergeFeature(guildId, feature, changes);
  writeFeature(guildId, feature, next);
  if (feature === 'qotd') require('./qotd').onSaved(guildId, before, next);
  return next;
}

module.exports = { FEATURES, BACKUP, getFeature, mergeFeature, saveFeature };
