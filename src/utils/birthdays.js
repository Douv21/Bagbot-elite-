/** Anniversaires : dates des membres, annonce du jour, rôle temporaire et reprise de la liste DraftBot. */
const { EmbedBuilder } = require('discord.js');
const { db, isModuleEnabled } = require('../database/db');
const { HARMLESS } = require('./ticketPanelPublisher');

const TIME_ZONE = 'Europe/Paris';
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const DEFAULT_MESSAGE = 'Joyeux anniversaire {user} ! 🎉\nTout le serveur te souhaite une merveilleuse journée. 🎂';

db.prepare(`CREATE TABLE IF NOT EXISTS birthdays (
  guild_id TEXT NOT NULL, user_id TEXT NOT NULL, day INTEGER NOT NULL, month INTEGER NOT NULL, year INTEGER,
  source TEXT, last_announced TEXT, updated_at INTEGER, PRIMARY KEY (guild_id, user_id))`).run();
db.prepare(`CREATE TABLE IF NOT EXISTS birthday_config (
  guild_id TEXT PRIMARY KEY, channel_id TEXT, role_id TEXT, hour INTEGER DEFAULT 9, title TEXT, message TEXT, color TEXT, ping INTEGER DEFAULT 1)`).run();
try { db.prepare('ALTER TABLE birthday_config ADD COLUMN notify_role_id TEXT').run(); } catch (_) { /* déjà présente */ }
db.prepare(`CREATE TABLE IF NOT EXISTS birthday_roles (
  guild_id TEXT NOT NULL, user_id TEXT NOT NULL, role_id TEXT NOT NULL, given_on TEXT NOT NULL, PRIMARY KEY (guild_id, user_id, role_id))`).run();

const isLeap = year => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
const plain = text => String(text || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Date et heure à Paris, quel que soit le réglage du serveur. */
function parisNow(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(date).map(x => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, key: `${p.year}-${p.month}-${p.day}` };
}

function checkDate(day, month, year = null) {
  day = Number(day); month = Number(month);
  year = year === null || year === undefined || year === '' ? null : Number(year);
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error('Mois invalide.');
  if (year !== null && (!Number.isInteger(year) || year < 1920 || year > parisNow().year)) throw new Error('Année invalide.');
  if (!Number.isInteger(day) || day < 1 || day > new Date(Date.UTC(year || 2000, month, 0)).getUTCDate()) throw new Error('Jour invalide pour ce mois.');
  return { day, month, year };
}

const getBirthday = (guildId, userId) => db.prepare('SELECT * FROM birthdays WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
const getBirthdays = guildId => db.prepare('SELECT * FROM birthdays WHERE guild_id = ?').all(guildId);
const removeBirthday = (guildId, userId) => db.prepare('DELETE FROM birthdays WHERE guild_id = ? AND user_id = ?').run(guildId, userId).changes > 0;

function setBirthday(guildId, userId, day, month, year, source) {
  const d = checkDate(day, month, year);
  // last_announced est conservé : changer sa date le jour même ne relance pas l'annonce
  db.prepare(`INSERT INTO birthdays (guild_id, user_id, day, month, year, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET day = excluded.day, month = excluded.month, year = excluded.year, source = excluded.source, updated_at = excluded.updated_at`)
    .run(guildId, userId, d.day, d.month, d.year, source, Date.now());
  return d;
}

function getConfig(guildId) {
  return { guild_id: guildId, channel_id: null, role_id: null, notify_role_id: null, hour: 9, title: '🎂 Joyeux anniversaire !', message: DEFAULT_MESSAGE, color: '#FF69B4', ping: 1,
    ...Object.fromEntries(Object.entries(db.prepare('SELECT * FROM birthday_config WHERE guild_id = ?').get(guildId) || {}).filter(([, v]) => v !== null)) };
}

function saveConfig(guildId, c) {
  const id = value => (/^\d{17,20}$/.test(value || '') ? value : null);
  const hour = Number(c.hour);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new Error('Heure invalide.');
  if (!/^#[0-9a-f]{6}$/i.test(c.color || '')) throw new Error('Couleur invalide.');
  const title = String(c.title || '').trim(), message = String(c.message || '').trim();
  if (title.length > 200) throw new Error('Titre trop long (200 caractères maximum).');
  if (message.length > 1500) throw new Error('Message trop long (1500 caractères maximum).');
  db.prepare(`INSERT INTO birthday_config (guild_id, channel_id, role_id, hour, title, message, color, ping, notify_role_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET channel_id = excluded.channel_id, role_id = excluded.role_id, hour = excluded.hour, title = excluded.title, message = excluded.message, color = excluded.color, ping = excluded.ping, notify_role_id = excluded.notify_role_id`)
    .run(guildId, id(c.channel_id), id(c.role_id), hour, title || null, message || null, c.color, c.ping ? 1 : 0, c.notify_role_id === guildId ? null : id(c.notify_role_id));
}

/** Le 29 février se fête le 28 les années non bissextiles. */
const dayInYear = (b, year) => (b.day === 29 && b.month === 2 && !isLeap(year) ? 28 : b.day);

function upcoming(rows, now = parisNow()) {
  const today = Date.UTC(now.year, now.month - 1, now.day);
  return rows.map(b => {
    let year = now.year;
    if (Date.UTC(year, b.month - 1, dayInYear(b, year)) < today) year++;
    const time = Date.UTC(year, b.month - 1, dayInYear(b, year));
    return { ...b, inDays: Math.round((time - today) / 86400000), turning: b.year ? year - b.year : null };
  }).sort((a, b) => a.inDays - b.inDays);
}

const label = b => `${b.day === 1 ? '1er' : b.day} ${MONTHS[b.month - 1]}`;

function buildAnnouncement(config, member, birthday, now) {
  const fill = text => text.replace(/{user}/g, `<@${member.id}>`).replace(/{username}/g, member.displayName)
    .replace(/{server}/g, member.guild.name).replace(/{age}/g, birthday.year ? String(now.year - birthday.year) : '').replace(/ {2,}/g, ' ');
  const embed = new EmbedBuilder().setDescription(fill(config.message)).setColor(config.color);
  if (config.title) embed.setTitle(fill(config.title.replace(/{user}/g, '{username}')).slice(0, 256));
  const avatar = member.displayAvatarURL?.({ size: 256 });
  if (avatar) embed.setThumbnail(avatar);
  // Rôle choisi par les membres qui veulent être prévenus des anniversaires
  const notify = config.notify_role_id && member.guild.roles?.cache.has(config.notify_role_id) ? config.notify_role_id : null;
  const content = [config.ping && `<@${member.id}>`, notify && `<@&${notify}>`].filter(Boolean).join(' ');
  return { content: content || undefined, embeds: [embed], allowedMentions: { users: config.ping ? [member.id] : [], ...(notify ? { roles: [notify] } : {}) } };
}

function usableRole(guild, roleId) {
  const role = guild.roles.cache.get(roleId);
  if (!role || role.managed || role.id === guild.id || role.position >= guild.members.me.roles.highest.position) return null;
  return (BigInt(role.permissions.bitfield) & ~HARMLESS) === 0n ? role : null;
}

let running = false;
async function checkBirthdays(client, date = new Date()) {
  if (running) return;
  running = true;
  try {
    const now = parisNow(date);
    for (const row of db.prepare('SELECT * FROM birthday_roles WHERE given_on != ?').all(now.key)) {
      const guild = client.guilds.cache.get(row.guild_id);
      if (!guild) continue;
      const member = await guild.members.fetch(row.user_id).catch(error => (error.code === 10007 || error.code === 10013 ? null : undefined));
      if (member === undefined) continue; // Discord indisponible : nouvel essai à la prochaine minute
      const done = !member || !member.roles.cache.has(row.role_id) || !guild.roles.cache.has(row.role_id) ||
        await member.roles.remove(row.role_id, 'Fin de l\'anniversaire').then(() => true, error => { console.error('[Anniversaires] Retrait du rôle :', error.message); return false; });
      if (done) db.prepare('DELETE FROM birthday_roles WHERE guild_id = ? AND user_id = ? AND role_id = ?').run(row.guild_id, row.user_id, row.role_id);
    }
    for (const { guild_id: guildId } of db.prepare('SELECT guild_id FROM birthday_config WHERE channel_id IS NOT NULL').all()) {
      const guild = client.guilds.cache.get(guildId);
      const config = getConfig(guildId);
      if (!guild || now.hour < config.hour || !isModuleEnabled(guildId, 'birthdays')) continue;
      const channel = guild.channels.cache.get(config.channel_id);
      if (!channel?.isTextBased?.()) continue;
      const due = getBirthdays(guildId).filter(b => b.month === now.month && dayInYear(b, now.year) === now.day && b.last_announced !== now.key);
      for (const birthday of due) {
        const member = await guild.members.fetch(birthday.user_id).catch(error => (error.code === 10007 || error.code === 10013 ? null : undefined));
        if (member === undefined) continue;
        const markDone = () => db.prepare('UPDATE birthdays SET last_announced = ? WHERE guild_id = ? AND user_id = ?').run(now.key, guildId, birthday.user_id);
        if (!member) { markDone(); continue; } // parti du serveur : inutile de redemander toute la journée
        try {
          await channel.send(buildAnnouncement(config, member, birthday, now));
        } catch (error) {
          console.error('[Anniversaires] Annonce impossible :', error.message);
          continue;
        }
        markDone();
        const role = config.role_id && usableRole(guild, config.role_id);
        if (role && !member.roles.cache.has(role.id)) {
          await member.roles.add(role.id, 'Anniversaire').then(
            () => db.prepare('INSERT OR REPLACE INTO birthday_roles VALUES (?, ?, ?, ?)').run(guildId, member.id, role.id, now.key),
            error => console.error('[Anniversaires] Rôle impossible :', error.message));
        }
      }
    }
  } catch (error) {
    console.error('[Anniversaires] Erreur :', error);
  } finally {
    running = false;
  }
}

// --- Reprise d'une liste (DraftBot, ou texte collé) ---

const MONTH_PATTERN = 'janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|janv|fevr|fev|avr|juil|sept|oct|nov|dec';
const DATE_TEXT = new RegExp(`\\b(\\d{1,2})(?:er)?\\s+(${MONTH_PATTERN})\\b\\.?(?:\\s+((?:19|20)\\d{2})\\b)?`);
const DATE_NUMERIC = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-]((?:19|20)\d{2}))?\b/;
const DATE_TIMESTAMP = /<t:(-?\d+)(?::[a-z])?>/;

function findDate(line) {
  const text = plain(line);
  const valid = (match, day, month, year) => {
    // Une année proche désigne le prochain anniversaire, pas la naissance
    const birthYear = year && Number(year) < parisNow().year - 5 ? Number(year) : null;
    try { return { ...checkDate(day, month, birthYear), rest: text.replace(match, ' ') }; } catch (_) { return null; }
  };
  let m = text.match(DATE_TEXT);
  if (m) return valid(m[0], m[1], ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec'].findIndex(x => m[2].startsWith(x)) + 1, m[3]);
  m = text.match(DATE_TIMESTAMP);
  if (m) { const d = parisNow(new Date(Number(m[1]) * 1000)); return valid(m[0], d.day, d.month, d.year); }
  m = text.match(DATE_NUMERIC);
  return m ? valid(m[0], m[1], m[2], m[3]) : null;
}

const nameKey = text => plain(text).replace(/<[^>]*>/g, ' ').replace(/[^\p{L}\p{N}_.]+/gu, ' ').trim();

/** members : [{ id, names: [...] }]. Rend les dates reconnues et les lignes datées dont le membre est introuvable. */
function parseList(text, members) {
  const byName = new Map();
  for (const m of members) for (const name of new Set(m.names.map(nameKey).filter(Boolean))) byName.set(name, byName.has(name) && byName.get(name) !== m.id ? 'ambigu' : m.id);
  const WEEKDAY = /\b(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/g;
  const cleanName = s => nameKey(s.replace(WEEKDAY, ' ')
    .replace(/\(.*?\)/g, ' ').replace(/<t:[^>]*>/g, ' ').replace(/^\s*(?:#?\d{1,3}[.)]\s+)/, ' ').replace(/\b(?:dans \d+ (?:jours?|mois|semaines?)|\d{1,3} ans|aujourd'?hui|demain)\b/g, ' '))
    .replace(/^(?:le|:)\s+|\s+(?:le|:)$/g, '').trim();
  const known = new Set(members.map(m => m.id));
  const found = new Map(), unknown = [];
  let current = null, currentLine = null, pending = [];
  const named = text => {
    const parts = [cleanName(text)];
    if (!byName.has(parts[0])) parts.splice(0, 1, ...text.split(/,|&|\bet\b/).map(cleanName).filter(Boolean));
    return parts.length && parts.every(x => byName.has(x) && byName.get(x) !== 'ambigu') ? parts.map(x => byName.get(x)) : [];
  };
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /\bpage\b/i.test(line)) continue; // « Page 1/3 » n'est pas une date
    const date = findDate(line);
    let users = [...line.matchAll(/<@!?(\d{17,20})>/g)].map(m => m[1]);
    const rest = cleanName(date ? date.rest : plain(line));
    if (!users.length) users = named(date ? date.rest : plain(line));
    const gone = users.filter(id => !known.has(id));
    users = users.filter(id => known.has(id));
    if (date && users.length) { users.forEach(id => found.set(id, date)); current = null; pending = []; }
    else if (date && gone.length) { unknown.push(line); current = null; }
    else if (date && pending.length) { pending.forEach(id => found.set(id, date)); pending = []; current = null; }
    else if (date && rest) { unknown.push(line); current = date; currentLine = line; }
    else if (date) { current = date; currentLine = null; }
    else if (users.length && current) {
      users.forEach(id => found.set(id, current));
      if (currentLine) { unknown.splice(unknown.lastIndexOf(currentLine), 1); currentLine = null; } // c'était un titre daté
    }
    else if (users.length) pending = users;
  }
  return { entries: [...found].map(([userId, d]) => ({ userId, day: d.day, month: d.month, year: d.year })), unknown };
}

const guildMembers = guild => [...guild.members.cache.values()].filter(m => !m.user.bot)
  .map(m => ({ id: m.id, names: [m.displayName, m.user.globalName, m.user.username].filter(Boolean) }));

/** N'écrase jamais une date déjà enregistrée : celle du membre fait foi. */
async function importList(guild, text) {
  if (guild.members.cache.size < guild.memberCount) await require('./gatedAccess').loadMembers(guild).catch(() => null);
  const { entries, unknown } = parseList(text, guildMembers(guild));
  let added = 0, kept = 0;
  db.transaction(() => {
    for (const e of entries) {
      if (getBirthday(guild.id, e.userId)) { kept++; continue; }
      setBirthday(guild.id, e.userId, e.day, e.month, e.year, 'draftbot');
      added++;
    }
  })();
  return { added, kept, unknown: unknown.slice(0, 50) };
}

/** Tout le texte d'un message brut Discord, embeds et composants compris. */
function messageText(raw) {
  const out = [raw.content || ''];
  for (const e of raw.embeds || []) out.push(e.title || '', e.description || '', ...(e.fields || []).flatMap(f => [f.name, f.value]));
  const walk = list => { for (const c of list || []) { if (typeof c.content === 'string') out.push(c.content); walk(c.components); } };
  walk(raw.components);
  return out.filter(Boolean).join('\n');
}

const IMPORT_MINUTES = 10;
const sessions = new Map(); // salon -> import en cours

function startImport(interaction) {
  sessions.set(interaction.channelId, { interaction, until: Date.now() + IMPORT_MINUTES * 60000, added: 0, kept: new Set(), pages: new Set(), unknown: new Set(), queue: Promise.resolve() });
}

function onBotMessage(client, message) {
  const session = sessions.get(message.channelId);
  if (!session || !message.guildId) return;
  if (Date.now() > session.until) { sessions.delete(message.channelId); return; }
  if (message.author && (!message.author.bot || message.author.id === client.user.id)) return;
  session.queue = session.queue.then(async () => {
    const raw = await client.rest.get(`/channels/${message.channelId}/messages/${message.id}`);
    if (!raw.author?.bot || !/draft\s*bot/i.test(raw.author.username || '')) return;
    const text = messageText(raw);
    if (!text || session.pages.has(text)) return;
    session.pages.add(text);
    const guild = client.guilds.cache.get(message.guildId);
    const { entries } = parseList(text, guildMembers(guild));
    entries.forEach(e => { if (getBirthday(guild.id, e.userId)) session.kept.add(e.userId); });
    const result = await importList(guild, text);
    session.added += result.added;
    result.unknown.forEach(l => session.unknown.add(l));
    const missing = [...session.unknown];
    await session.interaction.editReply({
      content: `📥 **Import DraftBot en cours**\n✅ ${session.added} date(s) ajoutée(s)\n📄 ${session.pages.size} page(s) lue(s)` +
        (missing.length ? `\n⚠️ ${missing.length} ligne(s) sans membre reconnu :\n${missing.slice(0, 10).map(l => '• ' + l.slice(0, 80)).join('\n')}` : '') +
        '\n\nPasse à la page suivante de la liste, jusqu\'à la dernière.',
      allowedMentions: { parse: [] }
    }).catch(() => null);
  }).catch(error => console.error('[Anniversaires] Lecture de la liste :', error.message));
}

/** À appeler une seule fois, quand le bot est prêt. */
function startBirthdays(client) {
  client.on('messageCreate', message => onBotMessage(client, message));
  client.on('messageUpdate', (_, message) => onBotMessage(client, message));
  setInterval(() => checkBirthdays(client), 60000);
  checkBirthdays(client);
}

module.exports = { IMPORT_MINUTES, findDate, parisNow, checkDate, getBirthday, getBirthdays, setBirthday, removeBirthday, getConfig, saveConfig, upcoming, label, buildAnnouncement, usableRole, checkBirthdays, parseList, importList, messageText, startImport, onBotMessage, startBirthdays };
