/** Ordre d'essai des IA pour chaque usage, réglé une fois pour tous les serveurs. */
const { PROVIDERS, LABELS } = require('./qotd');

const CHAINS = { ...PROVIDERS, ollama: ['ollama', 'groq', 'gemini'] };
const BASIC = [['auto-groq', 'Auto : Groq, puis Gemini'], ['auto-gemini', 'Auto : Gemini, puis Groq']];
const WITH_LOCAL = [...BASIC, ['ollama', 'Ollama (local), puis Groq, puis Gemini']];

/**
 * L'accès gratuit de NVIDIA interdit le contenu sexuel et les données personnelles : il n'est proposé que pour des textes
 * tout public, et les pseudos sont remplacés par des repères avant l'envoi.
 */
const USAGES = {
  actions: { label: '💞 Actions normales', modes: LABELS, default: 'auto-groq', help: 'NVIDIA n\'écrit que les actions tout public (câlin, danse, rose…), sans recevoir les pseudos. Pour les actions plus sensuelles, l\'IA suivante prend le relais.' },
  annonces: { label: '📢 Annonces du bot (bump, boosts, largages) et phrase de /niveau', modes: LABELS, default: 'auto-groq', help: 'Les pseudos ne sont jamais envoyés à NVIDIA.' },
  messages: { label: '💰 Messages d\'argent et cadeaux', modes: WITH_LOCAL, default: 'auto-groq', help: 'Sans NVIDIA : ces textes sont sensuels.' },
  serveur: { label: '🛡️ Assistant du serveur', modes: WITH_LOCAL, default: 'auto-groq', help: 'Sans NVIDIA : l\'assistant lit les données du serveur.' },
  vision: { label: '👁️ Images et vérification d\'âge', modes: [...BASIC].reverse(), default: 'auto-gemini', help: 'Sans NVIDIA : ce sont des photos de membres.' }
};
// Seules actions que NVIDIA peut écrire
const CLEAN_ACTIONS = new Set(['calin', 'chatouiller', 'cuisiner', 'danser', 'dormir', 'embrasser', 'gifle', 'patpat', 'reanimer', 'reconforter', 'reveiller', 'rose']);

/** Mode enregistré pour un usage, ou celui par défaut. */
function modeOf(routes, usage) {
  let saved = routes;
  if (typeof routes === 'string') try { saved = JSON.parse(routes); } catch (_) { saved = {}; }
  const mode = saved?.[usage];
  return USAGES[usage].modes.some(([key]) => key === mode) ? mode : USAGES[usage].default;
}
/** Vérifie les choix envoyés par le dashboard. */
function cleanRoutes(values) {
  const out = {};
  for (const [usage, mode] of Object.entries(values || {})) {
    if (!Object.hasOwn(USAGES, usage) || !USAGES[usage].modes.some(([key]) => key === mode)) throw new Error('Choix d\'IA inconnu.');
    out[usage] = mode;
  }
  return out;
}
module.exports = { CHAINS, USAGES, CLEAN_ACTIONS, modeOf, cleanRoutes };
