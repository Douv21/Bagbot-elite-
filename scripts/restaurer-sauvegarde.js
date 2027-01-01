/**
 * Remet une sauvegarde du bot en place. À lancer quand le bot et le dashboard sont arrêtés :
 *   node scripts/restaurer-sauvegarde.js            → liste les sauvegardes
 *   node scripts/restaurer-sauvegarde.js <fichier>  → rétablit celle-ci (la base actuelle est gardée à côté)
 */
require('dotenv').config();
const fs = require('fs'), path = require('path'), net = require('net');
const Database = require('better-sqlite3');
const root = path.join(__dirname, '..'), base = path.join(root, 'database.sqlite'), dir = process.env.BAGBOT_BACKUP_DIR || path.join(root, 'backups');
const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^bagbot-.*\.sqlite$/.test(f)).sort().reverse() : [];
const wanted = process.argv[2];
const stop = text => { console.error(text); process.exit(1); };
const listening = port => new Promise(resolve => { const s = net.connect(port, '127.0.0.1'); s.once('connect', () => { s.destroy(); resolve(true); }); s.once('error', () => resolve(false)); });
(async () => {
  if (!wanted) return console.log(list.length ? `Sauvegardes dans ${dir} :\n${list.join('\n')}` : `Aucune sauvegarde dans ${dir}.`);
  const file = path.isAbsolute(wanted) ? wanted : path.join(dir, path.basename(wanted));
  if (!fs.existsSync(file)) stop('Sauvegarde introuvable : ' + file);
  if (await listening(Number(process.env.BOT_API_PORT || 49605))) stop('Le bot tourne encore : arrête le bot et le dashboard, puis relance cette commande.');
  const copy = new Database(file, { readonly: true });
  const ok = copy.pragma('quick_check', { simple: true }) === 'ok'; copy.close();
  if (!ok) stop('Cette sauvegarde est abîmée : choisis-en une autre.');
  const kept = `${base}.avant-restauration-${Date.now()}`;
  if (fs.existsSync(base)) { const current = new Database(base); current.pragma('wal_checkpoint(TRUNCATE)'); current.close(); fs.renameSync(base, kept); }
  for (const f of ['-wal', '-shm']) fs.rmSync(base + f, { force: true });
  fs.copyFileSync(file, base);
  console.log(`✅ Sauvegarde remise en place. Ancienne base gardée ici : ${kept}\nTu peux relancer le bot et le dashboard.`);
})();
