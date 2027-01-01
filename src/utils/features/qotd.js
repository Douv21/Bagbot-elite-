/** Question du jour : file de questions du staff, ou question écrite par l'IA, publiée une fois par jour. */
const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { db } = require('../../database/db');
const { getFeature } = require('./config');
const { sendableChannel, rolePing } = require('./common');
const { parisNow } = require('../birthdays');
const { PROVIDERS, TOPICS, BACKUP_QUESTIONS, TEMPLATES } = require('../../data/qotd');

db.prepare(`CREATE TABLE IF NOT EXISTS qotd_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, text TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'staff', status TEXT NOT NULL DEFAULT 'waiting', used_on TEXT, created_at INTEGER NOT NULL)`).run();
db.prepare('CREATE TABLE IF NOT EXISTS qotd_state (guild_id TEXT PRIMARY KEY, last_day TEXT, last_error TEXT)').run();

const plain = text => String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// Mots vides : « Quel est ton film préféré ? » et « Quel est ton plat préféré ? » ne sont pas la même question
const EMPTY = new Set('les des une est que qui quoi quel quelle quels quelles ton tes toi pour par avec dans sur plus pas tout tous toute toutes donc ait ont elle ils lui leur ses son mes mon cette ces etait serait'.split(' '));
const words = text => { const all = plain(text).split(' ').filter(w => w.length > 2), useful = all.filter(w => !EMPTY.has(w)); return new Set(useful.length ? useful : all); };
/** Même question, ou presque la même avec d'autres petits mots ? */
function tooClose(text, others) {
  const a = words(text), exact = plain(text);
  return others.some(other => {
    if (plain(other) === exact) return true;
    const b = words(other), common = [...a].filter(w => b.has(w)).length;
    return common / Math.max(1, a.size + b.size - common) >= 0.6;
  });
}
/** Toutes les questions du serveur, posées ou en attente : aucune n'est jamais oubliée. */
const past = guildId => db.prepare('SELECT text FROM qotd_questions WHERE guild_id = ? ORDER BY id DESC').all(guildId).map(r => r.text);
const asked = guildId => new Set(db.prepare("SELECT text FROM qotd_questions WHERE guild_id = ? AND status = 'used'").all(guildId).map(r => plain(r.text)));
const any = list => list[Math.floor(Math.random() * list.length)];

/** Une seule question propre, ou null. */
function readQuestion(raw) {
  const line = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').split('\n').map(l => l.replace(/^[\s\-*•\d.)]+/, '').replace(/^\**\s*question(?: du jour)?\s*:?\**\s*/i, '').replace(/^["«“\s]+|["»”\s]+$/g, '').replace(/\*\*/g, '').trim()).find(l => l.includes('?'));
  if (!line) return null;
  const text = line.slice(0, line.lastIndexOf('?') + 1).trim();
  return text.length >= 15 && text.length <= 250 && !/https?:|@everyone|@here|<[@#]/i.test(text) ? text : null;
}

const SYSTEM = `Tu écris la question du jour d'un serveur Discord francophone d'adultes. Règles :
- une seule question ouverte, en français correct, avec le tutoiement, 200 caractères maximum
- chaleureuse, facile à lancer, chacun peut y répondre sans se dévoiler
- jamais de sujet sexuel, politique, religieux, médical ou douloureux, ni de question sur l'âge, l'adresse, l'argent ou l'identité de quelqu'un
- aucune introduction, aucun guillemet, aucune explication : seulement la question`;

/** Ordre des IA : choix du serveur s'il en a un, sinon celui de l'administration (tous les serveurs). */
const orderFor = config => PROVIDERS[config.provider] || PROVIDERS[require('../../database/db').getAiConfig().qotd_provider] || PROVIDERS['auto-gemini'];

async function writeWithAi(guildId, config) {
  const { askProvider } = require('../aiManager');
  const known = past(guildId), refused = [];
  let reason = 'aucune clé active';
  for (const provider of orderFor(config)) {
    for (let attempt = 0; attempt < 3; attempt++) {
      // Un sujet tiré au sort à chaque essai : l'IA ne retombe pas toujours sur les mêmes idées
      const prompt = `${config.theme ? `Thèmes souhaités par le staff, à varier : ${config.theme}\n` : `Sujet du jour : ${any(TOPICS)}\n`}${known.length || refused.length ? `Questions déjà posées, à ne jamais répéter ni reformuler :\n${[...refused, ...known.slice(0, 60)].map(q => `- ${q}`).join('\n')}\n` : ''}Écris la question d'aujourd'hui.`;
      let raw;
      try { raw = await askProvider(provider, { systemPrompt: SYSTEM, userPrompt: prompt, temperature: 0.95, maxTokens: 200, timeoutMs: 25000 }); } catch (error) { reason = `${provider} : ${error.message}`; break; }
      if (raw === null) break; // pas de clé pour cette IA
      const text = readQuestion(raw);
      if (text && !tooClose(text, known)) return { text, provider };
      if (text) refused.push(text);
      reason = `${provider} : réponse inutilisable ou déjà posée`;
    }
  }
  throw new Error(`L'IA n'a pas donné de question (${reason.slice(0, 200)}).`);
}

/** Question de secours jamais posée ici, ou null quand tout a servi. */
function backupQuestion(guildId) {
  const known = new Set(past(guildId).map(plain)), fresh = list => list.filter(q => !known.has(plain(q)));
  return any(fresh(BACKUP_QUESTIONS)) || any(fresh(TEMPLATES.flatMap(t => TOPICS.map(x => t.replace('{x}', x))))) || null;
}

const waiting = guildId => db.prepare("SELECT * FROM qotd_questions WHERE guild_id = ? AND status = 'waiting' ORDER BY id").all(guildId);
function add(guildId, text, source = 'staff') {
  text = String(text || '').trim();
  if (text.length < 5 || text.length > 300) throw new Error('Une question fait entre 5 et 300 caractères.');
  if (past(guildId).some(q => plain(q) === plain(text))) throw new Error('Cette question est déjà en attente ou a déjà été posée.');
  if (waiting(guildId).length >= 200) throw new Error('200 questions attendent déjà.');
  return Number(db.prepare('INSERT INTO qotd_questions (guild_id, text, source, created_at) VALUES (?, ?, ?, ?)').run(guildId, text, source, Date.now()).lastInsertRowid);
}
/** Ajoute plusieurs questions ; celles déjà connues sont laissées de côté. */
function addMany(guildId, lines) {
  let added = 0, known = 0;
  for (const line of lines) { try { add(guildId, line); added++; } catch (error) { if (!/déjà été posée/.test(error.message)) throw error; known++; } }
  return { added, known };
}
const remove = (guildId, id) => db.prepare("DELETE FROM qotd_questions WHERE id = ? AND guild_id = ? AND status = 'waiting'").run(Number(id), guildId).changes > 0;
/** Ajoute à la file une question écrite par l'IA : le staff peut la relire avant qu'elle parte. */
async function generate(guildId) {
  const { text, provider } = await writeWithAi(guildId, getFeature(guildId, 'qotd'));
  return { id: add(guildId, text, provider), text, provider };
}

/** Question à publier : { id?, text, source } ou null si la file est vide et l'IA non souhaitée. */
async function pickQuestion(guildId, config) {
  // Une question en attente déjà posée (ajoutée avant ce contrôle) est retirée de la file
  const done = asked(guildId);
  for (const q of waiting(guildId)) if (done.has(plain(q.text))) remove(guildId, q.id);
  const next = waiting(guildId)[0];
  if (config.source !== 'ai' && next) return { id: next.id, text: next.text, source: next.source };
  if (config.source === 'queue') return null;
  try {
    const { text, provider } = await writeWithAi(guildId, config);
    return { text, source: provider };
  } catch (error) {
    console.error('[Question du jour]', error.message);
    setError(guildId, error.message);
    if (next) return { id: next.id, text: next.text, source: next.source };
const text = backupQuestion(guildId);
    return text && { text, source: 'secours' };
  }
}
const setError = (guildId, message) => db.prepare('INSERT INTO qotd_state (guild_id, last_error) VALUES (?, ?) ON CONFLICT(guild_id) DO UPDATE SET last_error = excluded.last_error').run(guildId, message);
const state = guildId => db.prepare('SELECT * FROM qotd_state WHERE guild_id = ?').get(guildId) || { last_day: null, last_error: null };

const publishing = new Set();
async function publish(guild, { manual = false } = {}) {
  if (publishing.has(guild.id)) throw new Error('Une question est déjà en cours de publication.');
  publishing.add(guild.id);
  try {
    const config = getFeature(guild.id, 'qotd'), channel = sendableChannel(guild, config.channel_id), today = parisNow().key;
    setError(guild.id, null);
    const question = await pickQuestion(guild.id, config);
    if (!question) { setError(guild.id, 'Aucune question en attente.'); if (manual) throw new Error('Aucune question en attente.'); markDay(guild.id, today); return null; }
    const message = await channel.send({ embeds: [new EmbedBuilder().setTitle(config.title).setDescription(`## ${question.text}`).setColor(config.color)], ...rolePing(guild, config.role_id) });
    if (question.id) db.prepare("UPDATE qotd_questions SET status = 'used', used_on = ? WHERE id = ?").run(today, question.id);
    else db.prepare("INSERT INTO qotd_questions (guild_id, text, source, status, used_on, created_at) VALUES (?, ?, ?, 'used', ?, ?)").run(guild.id, question.text, question.source, today, Date.now());
    markDay(guild.id, today);
    if (config.thread && channel.permissionsFor(guild.members.me).has(PermissionFlagsBits.CreatePublicThreads)) {
      await message.startThread({ name: question.text.slice(0, 95), autoArchiveDuration: 1440, reason: 'Question du jour' }).catch(error => console.error('[Question du jour] Fil :', error.message));
    }
    return { ...question, channel };
  } finally { publishing.delete(guild.id); }
}
const markDay = (guildId, day) => db.prepare('INSERT INTO qotd_state (guild_id, last_day) VALUES (?, ?) ON CONFLICT(guild_id) DO UPDATE SET last_day = excluded.last_day').run(guildId, day);

/** Activée ou avancée après l'heure prévue : la première question part le lendemain, pas dans la minute. */
function onSaved(guildId, before, next, now = parisNow()) {
  if (next.enabled && now.hour >= next.hour && (!before.enabled || before.hour > now.hour) && state(guildId).last_day !== now.key) markDay(guildId, now.key);
}

async function tick(client, now = parisNow()) {
  for (const { guild_id: guildId } of db.prepare("SELECT guild_id FROM feature_config WHERE feature = 'qotd'").all()) {
    const guild = client.guilds.cache.get(guildId), config = getFeature(guildId, 'qotd');
    if (!guild || !config.enabled || now.hour < config.hour || state(guildId).last_day === now.key || publishing.has(guildId)) continue;
    await publish(guild).catch(error => { console.error('[Question du jour]', error.message); setError(guildId, error.message); });
  }
}

const list = guildId => ({ waiting: waiting(guildId).map(q => ({ id: q.id, text: q.text, source: q.source })), used: db.prepare("SELECT text, source, used_on FROM qotd_questions WHERE guild_id = ? AND status = 'used' ORDER BY id DESC LIMIT 10").all(guildId), state: state(guildId) });

module.exports = { add, addMany, writeWithAi, orderFor, backupQuestion, remove, generate, publish, tick, list, onSaved, readQuestion, tooClose, BACKUP_QUESTIONS };
