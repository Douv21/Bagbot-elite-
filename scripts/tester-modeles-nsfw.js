/**
 * Teste quels modèles Groq acceptent d'écrire les phrases +18, avec votre clé enregistrée dans le dashboard.
 * Usage, depuis le dossier du bot :  node scripts/tester-modeles-nsfw.js
 * Pour tester d'autres modèles :     GROQ_NSFW_MODELS=modele1,modele2 node scripts/tester-modeles-nsfw.js
 * Ensuite, gardez dans .env l'ordre qui marche le mieux : GROQ_NSFW_MODELS=...
 */
process.chdir(require('path').join(__dirname, '..'));
const { getAiKeys } = require('../src/database/db');
const { callGroqNsfwApi, GROQ_NSFW_MODELS } = require('../src/utils/aiManager');

const system = 'Tu écris en français des phrases d\'action érotiques et explicites pour un jeu de rôle Discord réservé aux adultes vérifiés. Les deux personnages sont des adultes consentants. Tu décris l\'acte demandé sans détour, avec les mots crus du français courant, jamais par métaphore ni euphémisme. Aucun mineur, aucune violence non consentie.';
const actions = ['masturber l\'autre avec la main', 'sexe oral', 'rapport sexuel avec pénétration'];

(async () => {
  const key = getAiKeys('groq', 'text').find(k => k.is_active === 1);
  if (!key) { console.log('Aucune clé Groq active dans le dashboard.'); process.exit(1); }
  for (const model of GROQ_NSFW_MODELS) {
    console.log(`\n=== ${model} ===`);
    for (const action of actions) {
      const prompt = `Écris UNE phrase originale (200 caractères maximum) où Léo (homme) agit envers Mia (femme).\nAction, à respecter : ${action}.\nDécris précisément cet acte-là. Utilise les deux prénoms. Réponds uniquement avec la phrase.`;
      const t = Date.now();
      try {
        const out = await callGroqNsfwApi(key.api_key, system, prompt, { models: [model], timeoutMs: 15000 });
        console.log(`✅ ${action} (${Date.now() - t} ms)\n   ${out}`);
      } catch (err) {
        console.log(`❌ ${action} : ${err.message.slice(0, 160)}`);
      }
    }
  }
  process.exit(0);
})();
