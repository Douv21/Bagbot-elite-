/** Sauvegarde quotidienne de la base du bot : copie à chaud, vérifiée, avec ménage des anciennes. */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { db } = require('../../database/db');
const { getFeature } = require('./config');
const { parisNow } = require('../birthdays');

const DIR = process.env.BAGBOT_BACKUP_DIR || path.join(__dirname, '../../../backups');
const NAME = /^bagbot-\d{4}-\d{2}-\d{2}_\d{2}h\d{2}(?:m\d{2})?\.sqlite$/;
db.prepare('CREATE TABLE IF NOT EXISTS backup_state (id INTEGER PRIMARY KEY CHECK (id = 1), last_day TEXT, last_ok INTEGER, last_error TEXT)').run();
db.prepare('INSERT OR IGNORE INTO backup_state (id) VALUES (1)').run();

const setState = values => db.prepare(`UPDATE backup_state SET ${Object.keys(values).map(k => `${k} = ?`).join(', ')} WHERE id = 1`).run(...Object.values(values));
const files = dir => { try { return fs.readdirSync(dir).filter(f => NAME.test(f)).sort().reverse(); } catch (_) { return []; } };
const list = () => files(DIR).map(name => ({ name, size: fs.statSync(path.join(DIR, name)).size }));

function verify(file) {
  const copy = new Database(file, { readonly: true, fileMustExist: true });
  try { if (copy.pragma('quick_check', { simple: true }) !== 'ok') throw new Error('la copie est abîmée'); } finally { copy.close(); }
}
function room(dir, needed) {
  try { const s = fs.statfsSync(dir); return s.bavail * s.bsize > needed; } catch (_) { return true; }
}
const prune = (dir, keep) => files(dir).slice(keep).forEach(f => fs.rmSync(path.join(dir, f), { force: true }));

let running = null;
function run() {
  running ||= doBackup().finally(() => { running = null; });
  return running;
}
async function doBackup() {
  const config = getFeature(null, 'backup');
  const p = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const part = type => p.find(x => x.type === type).value;
  const name = `bagbot-${parisNow().key}_${part('hour')}h${part('minute')}m${part('second')}.sqlite`;
  const target = path.join(DIR, name), temp = target + '.tmp';
  try {
    // La base contient des clés d'API et des données de membres : dossier lisible par le bot seulement
    fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
    const size = fs.statSync(db.name).size;
    if (!room(DIR, size * 1.2)) throw new Error('plus assez de place sur le disque');
    await db.backup(temp);
    fs.chmodSync(temp, 0o600);
    verify(temp);
    for (const f of ['-wal', '-shm']) fs.rmSync(temp + f, { force: true });
    fs.renameSync(temp, target);
    prune(DIR, config.keep);
    setState({ last_ok: Date.now(), last_error: null });
  } catch (error) {
    for (const f of ['', '-wal', '-shm', '-journal']) fs.rmSync(temp + f, { force: true });
    setState({ last_error: `Sauvegarde impossible : ${error.message}` });
    throw new Error(`Sauvegarde impossible : ${error.message}`);
  }
  let copied = null;
  if (config.copy_dir) {
    const copy = path.join(config.copy_dir, name);
    try {
      if (!path.isAbsolute(config.copy_dir) || !fs.statSync(config.copy_dir).isDirectory()) throw new Error('dossier introuvable');
      fs.copyFileSync(target, copy + '.tmp'); fs.chmodSync(copy + '.tmp', 0o600); fs.renameSync(copy + '.tmp', copy);
      prune(config.copy_dir, config.keep);
      copied = config.copy_dir;
    } catch (error) {
      fs.rmSync(copy + '.tmp', { force: true });
      setState({ last_error: `Sauvegarde faite, mais pas la copie dans ${config.copy_dir} : ${error.message}` });
    }
  }
  console.log(`[Sauvegarde] ${name}${copied ? ' + copie' : ''}`);
  return { name, copied };
}

async function tick(now = parisNow()) {
  const config = getFeature(null, 'backup');
  if (!config.enabled || now.hour < config.hour || db.prepare('SELECT last_day FROM backup_state').get().last_day === now.key) return;
  setState({ last_day: now.key }); // un seul essai automatique par jour, l'erreur reste visible dans le dashboard
  await run().catch(error => console.error('[Sauvegarde]', error.message));
}
const status = () => ({ ...db.prepare('SELECT last_ok, last_error FROM backup_state').get(), files: list(), dir: DIR });

module.exports = { run, tick, status, list, DIR, NAME };
