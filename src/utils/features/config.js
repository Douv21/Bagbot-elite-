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
      { key: 'provider', type: 'select', label: 'IA utilisée', default: 'auto', options: [['auto', 'Choix commun (Administration propriétaire)'], ...require('../../data/qotd').LABELS, ['gemini', 'Gemini d\'abord'], ['groq', 'Groq d\'abord']], help: 'Si l\'IA choisie ne répond pas, les autres prennent le relais, dans l\'ordre indiqué.' },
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
  },
  photos: {
    label: 'Photos protégées',
    fields: [
      { key: 'enabled', type: 'bool', label: 'Activer les photos protégées', default: false, help: 'La photo n\'apparaît pas dans le salon : chacun l\'ouvre pour lui seul, avec son pseudo et la date en filigrane. Une capture d\'écran reste possible.' },
      { key: 'channel_ids', type: 'channels', label: 'Salons où c\'est au choix du membre', help: 'Avec /photo. Une photo postée normalement reste comme avant.' },
      { key: 'required_channels', type: 'channels', label: 'Salons où c\'est obligatoire', help: 'Une photo postée normalement est retirée, puis republiée protégée par le bot. Les vidéos et les GIF ne sont pas protégés.' },
      { key: 'seconds', type: 'int', label: 'Durée d\'affichage, en secondes', min: 10, max: 600, default: 60 },
      { key: 'keep_days', type: 'int', label: 'Photo effacée après… jours', min: 1, max: 90, default: 30 },
      { key: 'manager_roles', type: 'roles', label: 'Rôles qui peuvent voir qui a ouvert une photo', help: STAFF_HELP + ' Appui long sur la photo, puis Applications, « Qui a vu cette photo ».' }
    ]
  },
  cooldowns: {
    label: 'Délais des actions',
    fields: [
      { type: 'heading', label: '⏳ Délai', help: 'Temps d\'attente avant qu\'un membre puisse refaire une action (/calin, /gifle…). Rien ne change en message privé.' },
      { key: 'enabled', type: 'bool', label: 'Activer les délais', default: false },
      { key: 'seconds', type: 'int', label: 'Actions normales : délai en secondes', min: 0, max: 86400, default: 0, help: '60 = 1 minute, 3600 = 1 heure. 0 : pas d\'attente.' },
      { key: 'nsfw_seconds', type: 'int', label: 'Actions 18+ : délai en secondes', min: 0, max: 86400, default: 180, help: `180 = 3 minutes. Actions concernées : ${require('../../data/nsfwActions').map(a => '/' + a).join(', ')}.` },
      { key: 'shared', type: 'bool', label: 'Une seule attente pour toutes les actions', default: false, help: 'Oui : après une action, il faut attendre avant d\'en faire n\'importe quelle autre. Non : chaque action a sa propre attente.' },
      { key: 'staff_exempt', type: 'bool', label: 'Le staff n\'attend jamais', default: true, help: 'Membres qui peuvent exclure, expulser ou bannir, et rôles administrateur et modérateur du bot. Le propriétaire du serveur n\'attend jamais, quel que soit ce choix.' },
      { type: 'heading', label: '🎚️ Réglage par action', help: 'Case vide : l\'action suit le délai ci-dessus. 0 : jamais d\'attente pour cette action.' },
      { key: 'per_action', type: 'delays', label: 'Délai de chaque action, en secondes', max: 86400, unit: 'secondes', default: {} },
      { type: 'heading', label: '✨ Réductions', help: 'Un niveau ou un rôle peut réduire l\'attente. 100 % la supprime. Si un membre a droit à plusieurs réductions, la plus forte compte : elles ne s\'additionnent pas.' },
      { key: 'reductions', type: 'reductions', label: 'Réductions', default: [] }
    ]
  },
  failures: {
    label: 'Échecs des actions',
    fields: [
      { type: 'heading', label: '💥 Échecs', help: 'Une action peut rater : le bot publie une phrase drôle et un GIF d\'échec, sans pièces ni karma. Les actions du propriétaire du serveur ne ratent jamais. Rien ne change en message privé.' },
      { key: 'enabled', type: 'bool', label: 'Activer les échecs', default: false },
      { key: 'rate', type: 'int', label: 'Chance de rater, en %', min: 0, max: 100, default: 15, help: '15 : environ une action sur sept échoue.' },
      { key: 'wait_after', type: 'bool', label: 'Attendre aussi après un échec', default: true, help: 'Si les délais sont actifs. Non : après un échec, le membre peut réessayer tout de suite.' },
      { type: 'heading', label: '🎚️ Réglage par action', help: 'Case vide : l\'action suit la chance générale. 0 : elle ne rate jamais.' },
      { key: 'per_action', type: 'delays', label: 'Chance de rater de chaque action, en %', max: 100, unit: '%', default: {} }
    ]
  },
  moderation: {
    label: 'Contrôle et sérénité',
    fields: [
      { type: 'heading', label: 'Général', help: 'Tout reste sur ce serveur : le bot ne connaît pas et ne partage pas les sanctions d\'autres serveurs.' },
      { key: 'enabled', type: 'bool', label: 'Activer le contrôle du serveur', default: false, help: 'Active la fiche d\'arrivée, l\'historique des sanctions, les signalements, les contestations et l\'anti-raid.' },
      { key: 'staff_channel', type: 'channel', label: 'Salon du staff', help: 'Reçoit les fiches, signalements, contestations et alertes. Choisissez un salon que seul le staff peut voir.' },
      { key: 'staff_role', type: 'role', label: 'Rôle à prévenir (facultatif)', help: 'Mentionné seulement pour une alerte, un signalement ou une contestation, jamais pour une arrivée normale.' },
      { key: 'keep_months', type: 'int', label: 'Durée de conservation des dossiers, en mois', min: 1, max: 36, default: 12, help: 'Passé ce délai, sanctions et signalements sont effacés. Un ban toujours en cours reste noté.' },
      { type: 'heading', label: '🔍 Fiche d\'arrivée', help: 'À chaque arrivée : âge du compte, avatar, signalement « spammeur » de Discord, personne qui a invité, retour éventuel et sanctions déjà reçues ici.' },
      { key: 'arrivals', type: 'bool', label: 'Envoyer une fiche à chaque arrivée', default: true },
      { key: 'min_age_days', type: 'int', label: 'Alerte si le compte a moins de… jours', min: 0, max: 365, default: 7, help: '0 : pas d\'alerte sur l\'âge du compte.' },
      { key: 'young_action', type: 'select', label: 'Pour un compte trop récent', default: 'alert', options: [['alert', 'Prévenir le staff'], ['quarantine', 'Prévenir et mettre en quarantaine']] },
      { type: 'heading', label: '⚖️ Sanctions graduées', help: 'À force d\'avertissements, le bot exclut temporairement le membre. Il ne bannit et n\'expulse jamais tout seul.' },
      { key: 'escalate', type: 'bool', label: 'Activer les sanctions graduées', default: false },
      { key: 'warn_days', type: 'int', label: 'Un avertissement compte pendant… jours', min: 1, max: 365, default: 60 },
      { key: 'auto_warns', type: 'bool', label: 'Compter aussi les avertissements de l\'automodération', default: true },
      { key: 'step1_warns', type: 'int', label: 'Palier 1 : nombre d\'avertissements', min: 0, max: 50, default: 3, help: '0 : palier désactivé.' },
      { key: 'step1_minutes', type: 'int', label: 'Palier 1 : exclusion, en minutes', min: 1, max: 40320, default: 60 },
      { key: 'step2_warns', type: 'int', label: 'Palier 2 : nombre d\'avertissements', min: 0, max: 50, default: 5 },
      { key: 'step2_minutes', type: 'int', label: 'Palier 2 : exclusion, en minutes', min: 1, max: 40320, default: 1440, help: '1440 minutes : 1 jour.' },
      { key: 'step3_warns', type: 'int', label: 'Palier 3 : alerter le staff à… avertissements', min: 0, max: 50, default: 7, help: 'Le staff décide alors de la suite.' },
      { type: 'heading', label: '🙋 Information et contestation' },
      { key: 'notify', type: 'bool', label: 'Prévenir le membre sanctionné en message privé', default: true, help: 'Il reçoit le motif et la durée, sans le nom du modérateur.' },
      { key: 'appeals', type: 'bool', label: 'Permettre de contester une sanction', default: true, help: 'Un bouton dans ce message privé, utilisable une fois par sanction pendant 30 jours.' },
      { type: 'heading', label: '🚨 Signalements', help: 'Clic droit (ou appui long) sur un message ou un membre, puis Applications : le staff est prévenu, la personne signalée ne voit rien.' },
      { key: 'reports', type: 'bool', label: 'Permettre aux membres de signaler', default: true },
      { type: 'heading', label: '🌊 Anti-raid', help: 'Repère beaucoup d\'arrivées en peu de temps.' },
      { key: 'raid', type: 'bool', label: 'Activer l\'anti-raid', default: true },
      { key: 'raid_count', type: 'int', label: 'Nombre d\'arrivées', min: 3, max: 100, default: 8 },
      { key: 'raid_minutes', type: 'int', label: 'En… minutes', min: 1, max: 60, default: 5 },
      { key: 'raid_action', type: 'select', label: 'Pendant un raid', default: 'alert', options: [['alert', 'Prévenir le staff'], ['quarantine', 'Prévenir et mettre les arrivants en quarantaine']] },
      { type: 'heading', label: '🧊 Calmer un salon', help: 'Valeurs utilisées par /calme quand rien n\'est précisé. Cette commande marche même si le contrôle est éteint.' },
      { key: 'calm_minutes', type: 'int', label: 'Durée, en minutes', min: 1, max: 1440, default: 15 },
      { key: 'calm_slowmode', type: 'int', label: 'Attente entre deux messages, en secondes', min: 5, max: 21600, default: 30 },
      { key: 'calm_message', type: 'text', label: 'Message affiché', max: 500, default: 'On souffle un peu. Chacun peut donner son avis, sans attaque personnelle. Si quelque chose ne va pas, parlez-en au staff.' }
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
    case 'delays': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) bad();
      const known = new Set(require('./cooldowns').actionNames()), out = {};
      for (const [name, raw] of Object.entries(value)) {
        if (raw === '' || raw === null) continue; // case vide : délai général
        if (!known.has(name)) throw new Error(`Action inconnue : ${name}.`);
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 0 || n > field.max) throw new Error(`« ${field.label} », /${name} : entre 0 et ${field.max} ${field.unit}.`);
        out[name] = n;
      }
      return out;
    }
    case 'reductions': {
      if (!Array.isArray(value) || value.length > 30) bad();
      const out = value.map(r => {
        const percent = Number(r?.percent), level = Number(r?.level);
        if (!Number.isInteger(percent) || percent < 1 || percent > 100) throw new Error('Réduction : entre 1 et 100 %.');
        if (r.type === 'role') { if (!ID.test(r.role_id || '')) throw new Error('Réduction : choisissez un rôle.'); return { type: 'role', role_id: r.role_id, percent }; }
        if (r.type !== 'level' || !Number.isInteger(level) || level < 1 || level > 1000) throw new Error('Réduction : niveau entre 1 et 1000.');
        return { type: 'level', level, percent };
      });
      if (new Set(out.map(r => r.role_id || r.level)).size !== out.length) throw new Error('Le même niveau ou le même rôle est présent deux fois dans les réductions.');
      return out;
    }
    default: return bad();
  }
}

function getFeature(guildId, feature) {
  const schema = schemaOf(feature);
  const row = db.prepare('SELECT data_json FROM feature_config WHERE guild_id = ? AND feature = ?').get(feature === 'backup' ? GLOBAL : guildId, feature);
  let saved = {};
  try { saved = JSON.parse(row?.data_json || '{}'); } catch (_) { /* réglage illisible : valeurs par défaut */ }
  return Object.fromEntries(schema.fields.filter(f => f.key).map(f => [f.key, saved[f.key] !== undefined ? saved[f.key] : emptyOf(f)]));
}

/** Réglage complet après modification, sans l'enregistrer. */
function mergeFeature(guildId, feature, changes) {
  const schema = schemaOf(feature), next = getFeature(guildId, feature);
  for (const key of Object.keys(changes || {})) if (!schema.fields.some(f => f.key === key)) throw new Error(`Réglage inconnu : ${key}.`);
  for (const f of schema.fields) if (f.key && changes?.[f.key] !== undefined) next[f.key] = clean(f, changes[f.key]);
  if (next.enabled && ['starboard', 'qotd'].includes(feature) && !next.channel_id) throw new Error('Choisissez d\'abord un salon.');
  if (next.enabled && feature === 'voice' && !next.hub_ids.length) throw new Error('Choisissez au moins un salon vocal.');
  if (feature === 'moderation') {
    if (next.enabled && !next.staff_channel) throw new Error('Choisissez d\'abord le salon du staff.');
    const steps = [next.step1_warns, next.step2_warns, next.step3_warns].filter(Boolean);
    if (steps.some((n, i) => i && n <= steps[i - 1])) throw new Error('Chaque palier doit demander plus d\'avertissements que le précédent.');
  }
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
