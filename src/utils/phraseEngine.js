/**
 * Compose des phrases d'action variées sans dépendre d'une IA externe,
 * et garde en mémoire les dernières phrases pour éviter les répétitions.
 */
const { db } = require('../database/db');
const { getMemberGender } = require('./genderHelper');
const { AMBIANCES, REACTIONS, ACTIONS, SOLO, PUBLIC_ONLY } = require('../data/actionPhrases');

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
    // « de Alice » → « d'Alice », « que Alice » → « qu'Alice »
    .replace(/\b(d|qu)e \{([AT])\}/gi, (text, start, who) => (/^[aeiouyàâäéèêëîïôöùûü]/i.test(safeName(who === 'A' ? authorMember : targetMember, 'x')) ? `${start}'{${who}}` : text))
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

/** Mots du corps : l'IA les attribue parfois à la mauvaise personne, seules les phrases du bot (accordées) en contiennent. */
const ANATOMY = /(?<![\p{L}])(?:bites?|queues?|verges?|p[ée]nis|glands?|couilles?|bourses|testicules?|prostate|[ée]rections?|phallus|chattes?|vulves?|vagins?|clito\p{L}*|sexes?|godes?|gode-ceinture|seins?|t[ée]tons?|boxer|culottes?|semence|sperme|[ée]jacul\p{L}*|gicl\p{L}*|bander|mouill(?:er|e|ée?|ait))(?![\p{L}])/iu;
const MALE_ONLY = /(?<![\p{L}])(?:bites?|queues?|glands?|couilles?|boxer)(?![\p{L}])/iu;
const FEMALE_ONLY = /(?<![\p{L}])(?:chattes?|vulves?|clito\p{L}*)(?![\p{L}])/iu;
/** Un geste écrit pour le corps d'un homme (ou d'une femme) ne sert que si la cible en est un (ou une). Les mots accordés {a:…|…} conviennent à tous. */
function fitsTarget(text, targetMember) {
  const bare = text.replace(/\{[at]:[^{}]*\}/g, ''), gender = getMemberGender(targetMember).gender;
  return !(MALE_ONLY.test(bare) && gender !== 'homme') && !(FEMALE_ONLY.test(bare) && gender !== 'femme');
}

/** Tire les ingrédients d'une phrase : ambiance, geste propre à l'action, réaction. */
function pickIngredients(actionName, isSfw, isPrivate = false, { target = null, forAi = false } = {}) {
  const action = ACTIONS[actionName];
  if (!action) return null;
  const hot = !isSfw && action.hot;
  const ton = hot ? action.hotTon : action.ton;
  const usable = list => (isPrivate ? list.filter(text => !PUBLIC_ONLY.test(text)) : list);
  return {
    action: actionName,
    theme: action.theme,
    ton,
    ambiance: pick(usable(AMBIANCES[ton])),
    geste: pick(usable(hot ? action.hot : action.base).filter(text => (forAi ? !ANATOMY.test(text) : !target || fitsTarget(text, target)))),
    reaction: pick(usable(REACTIONS[ton]))
  };
}

function composePhrase(actionName, authorMember, targetMember, isSfw, recent = [], isPrivate = false) {
  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < 40; i++) {
    const ing = pickIngredients(actionName, isSfw, isPrivate, { target: targetMember });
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

/** Phrase d'une action sans cible, différente de la précédente quand c'est possible. */
function composeSolo(actionName, member, recent = []) {
  const phrases = (SOLO[actionName] || []).map(text => render(text, member, member));
  const fresh = phrases.filter(phrase => phrase !== recent[0]);
  return pick(fresh.length ? fresh : phrases) || null;
}

/**
 * En message privé, Discord ne donne que le compte : on retrouve les fiches de membre
 * (rôles, donc genre) sur un serveur que les deux personnes partagent avec le bot.
 */
async function findSharedMembers(author, target) {
  if (!target || target.bot) target = author; // action seule : seul l'auteur compte
  let best = null;
  for (const guild of author.client?.guilds?.cache?.values() || []) {
    const fetchMember = user => guild.members.cache.get(user.id) || guild.members.fetch(user.id).catch(() => null);
    const [a, t] = await Promise.all([fetchMember(author), fetchMember(target)]);
    if (!a || !t) continue;
    const score = [a, t].filter(m => getMemberGender(m).known).length;
    if (!best || score > best.score) best = { guild, author: a, target: t, score };
    if (score === 2) break;
  }
  return best;
}

/** Le ton chaud en privé suppose deux adultes : rôle de vérification s'il existe, sinon serveur avec salons +18. */
function areAdultsOn(shared) {
  const roles = db.prepare("SELECT DISTINCT age_verified_role_id AS id FROM ticket_options WHERE guild_id = ? AND age_verified_role_id IS NOT NULL AND age_verified_role_id != ''")
    .all(shared.guild.id).map(row => row.id);
  if (roles.length) return [shared.author, shared.target].every(m => roles.some(id => m.roles.cache.has(id)));
  return shared.guild.channels.cache.some(channel => channel.nsfw);
}

/** Phrases saisies dans le dashboard : une par ligne (l'ancien séparateur « || » marche aussi). */
const splitPhrases = text => String(text || '').split(/\r?\n|\|\|/).map(t => t.trim()).filter(t => t.length >= 3).slice(0, 100);

module.exports = { splitPhrases, pick, composeSolo, findSharedMembers, areAdultsOn, composePhrase, pickIngredients, render, safeName, getRecentPhrases, rememberPhrase, isTooSimilar, similarity, ANATOMY, fitsTarget };
