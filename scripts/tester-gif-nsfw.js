/**
 * Teste depuis le serveur la récupération d'un clip +18 par défaut (RedGifs), sans passer par Discord.
 * Usage, depuis le dossier du bot :  node scripts/tester-gif-nsfw.js branler
 */
process.chdir(require('path').join(__dirname, '..'));
const { fetchNsfwClip } = require('../src/utils/nsfwGifs');

(async () => {
  const action = process.argv[2] || 'branler';
  const fakeInteraction = { guild: null, channel: null };
  const clip = await fetchNsfwClip(action, fakeInteraction, null);
  console.log(clip ? `✅ Clip obtenu pour /${action} : ${clip.name}, ${Math.round(clip.attachment.length / 1024)} Ko` : `❌ Aucun clip pour /${action} (voir les lignes [GIF +18] ci-dessus)`);
  process.exit(0);
})();
