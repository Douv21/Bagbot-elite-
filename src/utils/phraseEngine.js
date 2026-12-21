/**
 * Compose des phrases d'action variées sans dépendre d'une IA externe,
 * et garde en mémoire les dernières phrases pour éviter les répétitions.
 */
const { db } = require('../database/db');
const { getMemberGender } = require('./genderHelper');
const { AMBIANCES, REACTIONS, ACTIONS } = require('../data/actionPhrases');

const HISTORY_SIZE = 150;
const TOO_SIMILAR = 0.6;

db.prepare(`
  CREATE TABLE IF NOT EXISTS action_phrase_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL,
    action_name TEXT NOT NULL,
    phrase TEXT NOT NULL
  )
`).run();
db.prepare('CREATE INDEX IF NOT EXISTS idx_action_phrase_history ON action_phrase_history (scope, action_name, id)').run();

const pick = list => list[Math.floor(Math.random() * list.length)];

function safeName(member, fallback) {
  const raw = String(member?.displayName || member?.username || fallback);
  return raw.replace(/[\r\n{}]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || fallback;
}

function render(template, authorMember, targetMember) {
  const female = { a: getMemberGender(authorMember).gender === 'femme', t: getMemberGender(targetMember).gender === 'femme' };
  return template
    .replace(/\{([at]):([^|{}]*)\|([^{}]*)\}/g, (_, who, m, f) => (female[who] ? f : m))
    .replace(/\{A\}/g, () => safeName(authorMember, 'Quelqu\'un'))
    .replace(/\{T\}/g, () => safeName(targetMember, 'quelqu\'un'));
}

const words = text => new Set(
  text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{3,}/g) || []
);

function similarity(a, b) {
  const wa = words(a);
  const wb = words(b);
  if (!wa.size || !wb.size) return 0;
  let common = 0;
  for (const w of wa) if (wb.has(w)) common++;
  return common / (wa.size + wb.size - common);
}

function getRecentPhrases(scope, actionName, limit = HISTORY_SIZE) {
  return db.prepare('SELECT phrase FROM action_phrase_history WHERE scope = ? AND action_name = ? ORDER BY id DESC LIMIT ?')
    .all(scope, actionName, limit).map(r => r.phrase);
}

function rememberPhrase(scope, actionName, phrase) {
  db.prepare('INSERT INTO action_phrase_history (scope, action_name, phrase) VALUES (?, ?, ?)').run(scope, actionName, phrase);
  db.prepare(`
    DELETE FROM action_phrase_history WHERE scope = ? AND action_name = ? AND id NOT IN (
      SELECT id FROM action_phrase_history WHERE scope = ? AND action_name = ? ORDER BY id DESC LIMIT ?
    )
  `).run(scope, actionName, scope, actionName, HISTORY_SIZE);
}

function isTooSimilar(phrase, recent) {
  return recent.some(old => similarity(phrase, old) >= TOO_SIMILAR);
}

/** Tire les ingrédients d'une phrase : ambiance, geste propre à l'action, réaction. */
function pickIngredients(actionName, isSfw) {
  const action = ACTIONS[actionName];
  if (!action) return null;
  const hot = !isSfw && action.hot;
  const ton = hot ? action.hotTon : action.ton;
  return {
    theme: action.theme,
    ton,
    ambiance: pick(AMBIANCES[ton]),
    geste: pick(hot ? action.hot : action.base),
    reaction: pick(REACTIONS[ton])
  };
}

function composePhrase(actionName, authorMember, targetMember, isSfw, recent = []) {
  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < 40; i++) {
    const ing = pickIngredients(actionName, isSfw);
    if (!ing) return null;
    const phrase = render([ing.ambiance, ing.geste, ing.reaction].filter(Boolean).join(' '), authorMember, targetMember);
    if (recent.includes(phrase)) continue;
    // Les phrases les plus récentes pèsent le plus : on évite de reprendre le même geste d'affilée.
    const score = Math.max(0, ...recent.slice(0, 4).map(old => similarity(phrase, old)));
    if (score < bestScore) { best = phrase; bestScore = score; }
    if (score < 0.25) break;
  }
  return best;
}

module.exports = { composePhrase, pickIngredients, render, safeName, getRecentPhrases, rememberPhrase, isTooSimilar, similarity };
