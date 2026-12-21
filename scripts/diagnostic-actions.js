/**
 * Diagnostic des GIF et des phrases d'action (lecture seule, ne modifie rien).
 * Usage, depuis le dossier du bot :  node scripts/diagnostic-actions.js
 */
process.chdir(require('path').join(__dirname, '..'));
const fs = require('fs');
const path = require('path');
const { db, getAiKeys } = require('../src/database/db');

const version = (() => { try { return require('child_process').execSync('git log --oneline -1').toString().trim(); } catch { return '?'; } })();
console.log('Version du bot :', version);

const actions = fs.readdirSync('src/commands/actions').map(f => f.replace(/\.js$/, ''));
const gifs = db.prepare('SELECT id, guild_id, action_name, gif_url FROM action_gifs').all();
console.log(`\nGIF enregistrés : ${gifs.length}`);

const byGuild = {};
for (const g of gifs) (byGuild[g.guild_id] ||= []).push(g);
for (const [guild, list] of Object.entries(byGuild)) {
  console.log(`\n— Serveur ${guild} : ${list.length} GIF`);
  const count = {};
  for (const g of list) count[g.action_name] = (count[g.action_name] || 0) + 1;
  console.log('  ' + Object.entries(count).sort().map(([a, n]) => `${a}:${n}`).join('  '));
  const unknown = Object.keys(count).filter(a => !actions.includes(a) && !['travailler', 'daily', 'pecher', 'crime', 'voler'].includes(a));
  if (unknown.length) console.log('  ⚠ Actions inconnues :', unknown.join(', '));
  const missing = actions.filter(a => !count[a]);
  if (missing.length) console.log('  Sans GIF :', missing.join(', '));
  const broken = list.filter(g => {
    const u = String(g.gif_url || '').trim();
    if (u.startsWith('/uploads/')) return !fs.existsSync(path.join('public', u));
    return !/^https?:\/\//.test(u);
  });
  if (broken.length) console.log(`  ⚠ ${broken.length} GIF introuvables :`, broken.slice(0, 5).map(g => `#${g.id} ${g.action_name} ${g.gif_url}`).join(' | '));
  const { isDirectImage } = require('../src/utils/gifResolver');
  const pages = list.filter(g => /^https?:\/\//.test(g.gif_url || '') && !isDirectImage(g.gif_url));
  if (pages.length) console.log(`  ℹ ${pages.length} liens de page (Tenor/Giphy…), convertis à l'envoi :`, pages.slice(0, 3).map(g => g.gif_url).join(' | '));
}

const keys = getAiKeys(null, 'text').filter(k => k.is_active === 1);
console.log('\nClés IA actives (texte) :', keys.map(k => k.provider).join(', ') || 'aucune');
console.log('Phrases perso :', db.prepare("SELECT guild_id, action_name FROM custom_action_messages WHERE COALESCE(target_message,'') != '' OR COALESCE(self_message,'') != ''").all().map(r => `${r.action_name}@${r.guild_id}`).join(', ') || 'aucune');

console.log('\nDernières phrases envoyées :');
for (const r of db.prepare('SELECT action_name, phrase FROM action_phrase_history ORDER BY id DESC LIMIT 8').all()) console.log(`  /${r.action_name} : ${r.phrase}`);
process.exit(0);
