/**
 * Teste depuis le serveur la récupération d'un clip +18 par défaut (RedGifs), sans passer par Discord.
 * Usage, depuis le dossier du bot :  node scripts/tester-gif-nsfw.js branler   (ou biffle, sucer…)
 */
process.chdir(require('path').join(__dirname, '..'));
const { fetchNsfwClip } = require('../src/utils/nsfwGifs');

(async () => {
  const action = process.argv[2] || 'branler';
  const { db } = require('../src/database/db');
  const configured = db.prepare('SELECT guild_id, gif_url FROM action_gifs WHERE action_name = ?').all(action);
  if (configured.length) {
    console.log(`ℹ ${configured.length} GIF déjà configuré(s) pour /${action} : ils passent avant le GIF automatique.`);
    configured.slice(0, 5).forEach(g => console.log(`   ${g.guild_id} → ${g.gif_url}`));
  }
  const fakeInteraction = { guild: null, channel: null };
  const clip = await fetchNsfwClip(action, fakeInteraction, null);
  console.log(clip ? `✅ Clip obtenu pour /${action} : ${clip.name}, ${Math.round(clip.attachment.length / 1024)} Ko` : `❌ Aucun clip pour /${action} (voir les lignes [GIF +18] ci-dessus)`);
  process.exit(0);
})();
