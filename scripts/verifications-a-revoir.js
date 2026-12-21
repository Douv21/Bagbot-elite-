// Liste les vérifications d'âge validées pendant la panne des modèles d'IA. Lecture seule.
// Usage : node scripts/verifications-a-revoir.js [AAAA-MM-JJ]
const path = require('path');
const Database = require('better-sqlite3');

const since = new Date(process.argv[2] || '2026-09-14');
if (Number.isNaN(since.getTime())) throw new Error('Date invalide, format attendu : AAAA-MM-JJ');

const db = new Database(path.join(__dirname, '../database.sqlite'), { readonly: true, fileMustExist: true });
const rows = db.prepare(`
  SELECT user_id, guild_id, verification_method, estimated_age, verified_at FROM age_verifications
  WHERE status = 'verified' AND verified_at >= ? ORDER BY verified_at
`).all(since.getTime());

console.log(`${rows.length} vérification(s) validée(s) depuis le ${since.toLocaleDateString('fr-FR')}`);
for (const r of rows) {
  const label = r.verification_method === 'document' ? 'DOCUMENT (à revoir en priorité)' : 'visage';
  console.log(`${new Date(r.verified_at).toLocaleString('fr-FR')} | membre ${r.user_id} | ${r.estimated_age} ans | ${label}`);
}
