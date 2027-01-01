/**
 * Contrôle et sérénité : dossiers de sanctions, paliers, fiche d'arrivée, signalements, contestations, anti-raid et salons au calme.
 * Tout est propre au serveur : aucune donnée ne vient d'un autre serveur ni n'y part.
 */
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, PermissionFlagsBits: F, AuditLogEvent: A, UserFlags } = require('discord.js');
const { db } = require('../../database/db');
const { getFeature } = require('./config');
const { DAY, stamp } = require('./common');
const { isolate, quarantineRole } = require('../quarantine');

db.prepare(`CREATE TABLE IF NOT EXISTS mod_cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, user_id TEXT NOT NULL, type TEXT NOT NULL, reason TEXT, moderator_id TEXT,
  minutes INTEGER, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL)`).run();
db.prepare('CREATE INDEX IF NOT EXISTS idx_mod_cases ON mod_cases (guild_id, user_id)').run();
db.prepare(`CREATE TABLE IF NOT EXISTS mod_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, reporter_id TEXT NOT NULL, target_id TEXT NOT NULL, channel_id TEXT, message_id TEXT,
  content TEXT, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', handler_id TEXT, created_at INTEGER NOT NULL)`).run();
db.prepare(`CREATE TABLE IF NOT EXISTS mod_appeals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, user_id TEXT NOT NULL, ref TEXT NOT NULL, text TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
  handler_id TEXT, created_at INTEGER NOT NULL, UNIQUE (guild_id, ref))`).run();
db.prepare('CREATE TABLE IF NOT EXISTS calm_channels (channel_id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, previous INTEGER NOT NULL, until INTEGER NOT NULL)').run();

const TYPES = { warn: ['⚠️', 'Avertissement'], timeout: ['⏱️', 'Exclusion temporaire'], kick: ['👢', 'Expulsion'], ban: ['🔨', 'Bannissement'], quarantine: ['☣️', 'Quarantaine'] };
const label = type => (TYPES[type] || ['•', type]).join(' ');
const settings = guildId => getFeature(guildId, 'moderation');
const isStaff = member => Boolean(member?.permissions?.any?.([F.ManageGuild, F.ModerateMembers, F.KickMembers, F.BanMembers]));
const short = (text, max) => { const t = String(text || '').trim(); return t.length > max ? t.slice(0, max - 1) + '…' : t; };
const span = minutes => (minutes >= 1440 ? `${Math.round(minutes / 144) / 10} jour(s)` : minutes >= 60 ? `${Math.round(minutes / 6) / 10} h` : `${minutes} min`).replace('.', ',');
const button = (id, text, emoji, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(`fx_mod:${id}`).setLabel(text).setEmoji(emoji).setStyle(style);
const buttons = (...list) => new ActionRowBuilder().addComponents(list);

/** Message au staff ; ping seulement quand il y a quelque chose à traiter. */
async function tellStaff(guild, view, ping = false) {
  const config = settings(guild.id), channel = guild.channels.cache.get(config.staff_channel);
  if (!channel?.isTextBased?.()) return null;
  const role = ping && config.staff_role !== guild.id ? guild.roles.cache.get(config.staff_role) : null;
  return channel.send({ ...view, ...(role ? { content: `<@&${role.id}>` } : {}), allowedMentions: { parse: [], roles: role ? [role.id] : [] } }).catch(error => { console.error('[Contrôle] Salon du staff :', error.message); return null; });
}

/* ---------- Dossiers ---------- */

const explicit = new Map(); // sanctions déjà notées par une commande : le journal d'audit ne les note pas une seconde fois
const keyOf = (guildId, userId, type) => `${guildId}:${userId}:${type}`;
function record(guild, { userId, type, reason, moderatorId, minutes = null }) {
  explicit.set(keyOf(guild.id, userId, type), Date.now());
  if (explicit.size > 500) explicit.delete(explicit.keys().next().value);
  if (!settings(guild.id).enabled) return null;
  return `c${db.prepare('INSERT INTO mod_cases (guild_id, user_id, type, reason, moderator_id, minutes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(guild.id, userId, type, short(reason, 500) || null, moderatorId, minutes, Date.now()).lastInsertRowid}`;
}

/** Sanctions d'un membre, de la plus récente à la plus ancienne. Les avertissements gardent leur table d'origine. */
function history(guildId, userId) {
  const warns = db.prepare('SELECT * FROM warnings WHERE guild_id = ? AND user_id = ?').all(guildId, userId).map(w => ({ ref: `w${w.id}`, user_id: w.user_id, type: 'warn', reason: w.reason, moderator_id: w.moderator_id, minutes: null, status: 'active', at: w.timestamp * 1000 }));
  const cases = db.prepare('SELECT * FROM mod_cases WHERE guild_id = ? AND user_id = ?').all(guildId, userId).map(c => ({ ref: `c${c.id}`, user_id: c.user_id, type: c.type, reason: c.reason, moderator_id: c.moderator_id, minutes: c.minutes, status: c.status, at: c.created_at }));
  return [...warns, ...cases].sort((a, b) => b.at - a.at);
}
function findCase(guildId, ref) {
  const [, kind, id] = String(ref || '').match(/^([wc])(\d+)$/) || [];
  if (!kind) return null;
  const row = db.prepare(`SELECT user_id FROM ${kind === 'w' ? 'warnings' : 'mod_cases'} WHERE id = ? AND guild_id = ?`).get(Number(id), guildId);
  return row ? history(guildId, row.user_id).find(c => c.ref === ref) : null;
}
function removeCase(guildId, ref) {
  const found = findCase(guildId, ref);
  if (!found) throw new Error('Cette sanction n\'est plus dans le dossier.');
  db.prepare(`DELETE FROM ${ref[0] === 'w' ? 'warnings' : 'mod_cases'} WHERE id = ? AND guild_id = ?`).run(Number(ref.slice(1)), guildId);
  return found;
}
const totals = list => Object.keys(TYPES).map(type => [type, list.filter(c => c.type === type && c.status === 'active').length]).filter(([, n]) => n).map(([type, n]) => `${label(type)} : **${n}**`).join('\n');

function fileEmbed(guild, user, { forStaff }) {
  const list = history(guild.id, user.id), config = settings(guild.id);
  const lines = list.slice(0, 12).map(c => `${label(c.type)}${c.minutes ? ` (${span(c.minutes)})` : ''} · ${stamp(c.at, 'd')}${c.status !== 'active' ? ' · *levée*' : ''}\n${short(c.reason, 140) || 'Sans motif'}${forStaff && c.moderator_id ? ` — par <@${c.moderator_id}>` : ''}`);
  const embed = new EmbedBuilder().setTitle(`📁 ${forStaff ? `Dossier de ${user.username}` : 'Ton dossier'}`.slice(0, 256)).setColor(list.length ? '#E67E22' : '#2ECC71')
    .setDescription(short([totals(list) || '✅ Aucune sanction sur ce serveur.', ...lines].join('\n\n'), 4000))
    .setFooter({ text: `${list.length > 12 ? `12 plus récentes sur ${list.length} · ` : ''}Ce serveur seulement · gardé ${config.keep_months} mois` });
  if (forStaff && user.displayAvatarURL) embed.setThumbnail(user.displayAvatarURL());
  return embed;
}

/* ---------- Sanctions ---------- */

/** Empêche de viser le staff, un bot, soi-même ou plus haut placé que soi. */
function targetProblem(guild, moderator, member, userId) {
  if (userId === moderator.id) return 'Tu ne peux pas te sanctionner toi-même.';
  if (userId === guild.ownerId) return 'Le propriétaire du serveur ne peut pas être sanctionné.';
  if (member?.user?.bot) return 'Un bot ne peut pas être sanctionné ici.';
  if (member && moderator.id !== guild.ownerId && member.roles.highest.position >= moderator.roles.highest.position) return 'Ce membre a un rôle égal ou supérieur au tien.';
  return null;
}

/** Message privé au membre, avec le bouton de contestation. Renvoie false s'il a fermé ses messages privés. */
async function notify(guild, user, { type, reason, minutes, ref }) {
  const config = settings(guild.id);
  if (!config.enabled || !config.notify || user.bot) return false;
  const embed = new EmbedBuilder().setTitle(`${label(type)} sur ${guild.name}`.slice(0, 256)).setColor('#E67E22')
    .setDescription([`**Motif :** ${short(reason, 800) || 'non précisé'}`, minutes ? `**Durée :** ${span(minutes)}` : null, config.appeals && ref ? '\nTu penses que c\'est une erreur ? Tu as 30 jours pour demander au staff de revoir cette décision, une seule fois.' : null].filter(Boolean).join('\n'));
  return user.send({ embeds: [embed], components: config.appeals && ref ? [buttons(button(`appeal:${guild.id}:${ref}`, 'Contester', '🙋'))] : [] }).then(() => true, () => false);
}

/** Note la sanction, prévient le membre puis l'applique. En cas d'échec, rien ne reste au dossier. */
async function sanction(guild, user, { type, reason, moderatorId, minutes = null }, act) {
  const ref = record(guild, { userId: user.id, type, reason, moderatorId, minutes });
  // Après un kick ou un ban, le bot ne peut plus écrire à la personne : le message part donc avant
  const before = type === 'kick' || type === 'ban';
  if (before) await notify(guild, user, { type, reason, minutes, ref });
  try { await act(); } catch (error) {
    if (ref) db.prepare('DELETE FROM mod_cases WHERE id = ?').run(Number(ref.slice(1)));
    throw error;
  }
  if (!before) await notify(guild, user, { type, reason, minutes, ref });
  return ref;
}

const activeWarns = (guildId, userId, config, botId) => db.prepare('SELECT COUNT(*) AS n FROM warnings WHERE guild_id = ? AND user_id = ? AND timestamp > ? AND (? = 1 OR moderator_id != ?)')
  .get(guildId, userId, Math.floor((Date.now() - config.warn_days * DAY) / 1000), config.auto_warns ? 1 : 0, botId).n;

/** Après un avertissement : applique le palier atteint. Renvoie une phrase à afficher, ou null. */
async function escalate(guild, user, botId) {
  const config = settings(guild.id);
  if (!config.enabled || !config.escalate) return null;
  const count = activeWarns(guild.id, user.id, config, botId);
  if (config.step3_warns && count >= config.step3_warns) {
    await tellStaff(guild, { embeds: [new EmbedBuilder().setTitle('⚖️ Palier maximum atteint').setColor('#E74C3C').setDescription(`<@${user.id}> (${user.username}) a **${count} avertissements** en cours. Au staff de décider de la suite.`)], components: [buttons(button(`file:${user.id}`, 'Voir le dossier', '📁'))] }, true);
    return `${count} avertissements : le staff est prévenu.`;
  }
  const step = [[config.step2_warns, config.step2_minutes], [config.step1_warns, config.step1_minutes]].find(([warns]) => warns && count === warns);
  if (!step) return null;
  const member = await guild.members.fetch(user.id).catch(() => null);
  if (!member?.moderatable) return null;
  const reason = `${count} avertissements en ${config.warn_days} jours`;
  await sanction(guild, user, { type: 'timeout', reason, moderatorId: botId, minutes: step[1] }, () => member.timeout(step[1] * 60000, reason));
  return `${count} avertissements : exclusion automatique de ${span(step[1])}.`;
}

/** Avertissement (commande, signalement ou automodération). */
async function warn(guild, user, reason, moderatorId, botId, { silent = false } = {}) {
  const ref = `w${db.prepare('INSERT INTO warnings (guild_id, user_id, reason, moderator_id, timestamp) VALUES (?, ?, ?, ?, ?)').run(guild.id, user.id, reason, moderatorId, Math.floor(Date.now() / 1000)).lastInsertRowid}`;
  if (!silent) await notify(guild, user, { type: 'warn', reason, ref });
  return { ref, escalation: await escalate(guild, user, botId).catch(error => { console.error('[Contrôle] Palier :', error.message); return null; }) };
}

/** Sanctions faites à la main dans Discord, par un autre bot ou par une autre fonction du bot. */
async function onAudit(entry, guild, botId) {
  const userId = entry.targetId;
  if (!userId || ![A.MemberBanAdd, A.MemberBanRemove, A.MemberKick, A.MemberUpdate].includes(entry.action)) return;
  const lift = type => db.prepare("UPDATE mod_cases SET status = 'lifted' WHERE guild_id = ? AND user_id = ? AND type = ? AND status = 'active'").run(guild.id, userId, type);
  if (entry.action === A.MemberBanRemove) return void lift('ban');
  let type = entry.action === A.MemberBanAdd ? 'ban' : 'kick', minutes = null;
  if (entry.action === A.MemberUpdate) {
    const change = entry.changes.find(c => c.key === 'communication_disabled_until');
    if (!change) return;
    const until = Date.parse(change.new || '');
    // Une exclusion déjà terminée garde son statut : seule une levée avant la fin compte
    if (!(until > Date.now())) return void (Date.parse(change.old || '') > Date.now() && lift('timeout'));
    type = 'timeout'; minutes = Math.max(1, Math.round((until - Date.now()) / 60000));
  }
  if (Date.now() - (explicit.get(keyOf(guild.id, userId, type)) || 0) < 30000) return;
  const ref = record(guild, { userId, type, reason: entry.reason, moderatorId: entry.executorId, minutes });
  if (!ref) return;
  // Exclusion temporaire : la personne est encore là, on peut la prévenir
  if (type === 'timeout') { const user = await guild.client.users.fetch(userId).catch(() => null); if (user) await notify(guild, user, { type, reason: entry.reason, minutes, ref }); }
}

/* ---------- Arrivées et raid ---------- */

const joins = new Map(); // serveur -> arrivées récentes
const raids = new Map(); // serveur -> fin de l'alerte
function raidState(guildId, config, now = Date.now()) {
  const list = (joins.get(guildId) || []).filter(t => now - t < config.raid_minutes * 60000);
  list.push(now);
  joins.set(guildId, list);
  const running = (raids.get(guildId) || 0) > now, hit = list.length >= config.raid_count;
  if (hit || running) raids.set(guildId, Math.max(raids.get(guildId) || 0, hit ? now + 900000 : 0));
  return { active: running || hit, started: hit && !running, count: list.length };
}

async function onJoin(member, invite = {}) {
  const { guild, user } = member, config = settings(guild.id);
  if (!config.enabled || user.bot) return;
  const raid = config.raid ? raidState(guild.id, config) : { active: false };
  if (raid.started) {
    await tellStaff(guild, {
      embeds: [new EmbedBuilder().setTitle('🌊 Arrivées inhabituelles').setColor('#E74C3C').setDescription(`**${raid.count} personnes** sont arrivées en moins de ${config.raid_minutes} min. C'est peut-être un raid, ou simplement un partage du lien.\n\n${config.raid_action === 'quarantine' ? 'Les prochains arrivants vont en quarantaine pendant 15 minutes.' : 'Rien n\'est fait automatiquement.'}`)],
      components: [buttons(button('invites:off', 'Suspendre les invitations', '⛔', ButtonStyle.Danger), button('invites:on', 'Rouvrir les invitations', '✅', ButtonStyle.Success))]
    }, true);
  }
  const ageDays = (Date.now() - user.createdTimestamp) / DAY, young = config.min_age_days > 0 && ageDays < config.min_age_days;
  const spammer = Boolean(user.flags?.has?.(UserFlags.Spammer)), past = history(guild.id, user.id), back = Boolean(member.flags?.has?.('DidRejoin'));
  let quarantined = null;
  if (((young && config.young_action === 'quarantine') || (raid.active && config.raid_action === 'quarantine')) && !(quarantineRole(guild).role && member.roles.cache.has(quarantineRole(guild).role.id))) {
    const reason = raid.active && config.raid_action === 'quarantine' ? 'Arrivées inhabituelles sur le serveur' : 'Compte Discord très récent, à vérifier par le staff';
    try { await isolate(member, reason); record(guild, { userId: user.id, type: 'quarantine', reason, moderatorId: guild.client.user.id }); quarantined = '☣️ Mis en quarantaine en attendant le staff'; } catch (error) { quarantined = `⚠️ Quarantaine impossible : ${error.message}`; }
  }
  if (!config.arrivals) return;
  const alerts = [young && `🕐 Compte créé il y a moins de ${config.min_age_days} jour(s)`, spammer && '🚩 Signalé comme spammeur par Discord', past.length && `📁 ${past.length} sanction(s) déjà reçue(s) ici`].filter(Boolean);
  const inviter = invite.inviterUser ? `<@${invite.inviterUser.id}>` : invite.inviterId === 'vanity' ? 'lien personnalisé' : 'inconnue';
  await tellStaff(guild, {
    embeds: [new EmbedBuilder().setTitle(alerts.length ? '🔍 Arrivée à vérifier' : '🔍 Nouvelle arrivée').setColor(alerts.length ? '#E67E22' : '#2ECC71').setThumbnail(user.displayAvatarURL())
      .setDescription([`<@${user.id}> (${user.username})`, ...alerts.map(a => `**${a}**`), quarantined, `\n**Compte créé :** ${stamp(user.createdTimestamp, 'D')} (${stamp(user.createdTimestamp)})`, `**Avatar :** ${user.avatar ? 'personnalisé' : 'par défaut'}`, `**Invitation de :** ${inviter}`, `**Déjà venu :** ${back ? 'oui' : 'non'}`, totals(past) ? `\n${totals(past)}` : null].filter(Boolean).join('\n'))
      .setFooter({ text: 'Un compte récent n\'est pas une faute : à vérifier avant toute décision.' })],
    components: [buttons(button(`file:${user.id}`, 'Dossier', '📁'), ...(quarantined?.startsWith('☣️') ? [] : [button(`isolate:${user.id}`, 'Quarantaine', '☣️', ButtonStyle.Danger)]))]
  }, alerts.length > 0);
}

/* ---------- Signalements ---------- */

const reportLimit = new Map();
function reportModal(kind, channelId, messageId, userId) {
  return new ModalBuilder().setCustomId(`fx_mod:report:${kind}:${channelId}:${messageId}:${userId}`).setTitle('Signaler au staff').addComponents(new ActionRowBuilder().addComponents(
    new TextInputBuilder().setCustomId('value').setLabel('Que se passe-t-il ?').setPlaceholder('Explique en quelques mots. Seul le staff lira ce message.').setStyle(TextInputStyle.Paragraph).setMinLength(5).setMaxLength(800).setRequired(true)));
}
function startReport(interaction, { user, message = null }) {
  const config = settings(interaction.guildId), no = content => interaction.reply({ content, ephemeral: true });
  if (!config.enabled || !config.reports) return no('Les signalements ne sont pas activés sur ce serveur. Contacte directement le staff.');
  if (user.id === interaction.user.id) return no('Tu ne peux pas te signaler toi-même. Si tu as besoin d\'aide, contacte le staff.');
  return interaction.showModal(reportModal(message ? 'm' : 'u', message ? message.channelId : '0', message ? message.id : '0', user.id));
}
async function saveReport(interaction, [kind, channelId, messageId, userId]) {
  const guild = interaction.guild, now = Date.now(), times = (reportLimit.get(interaction.user.id) || []).filter(t => now - t < 600000);
  const config = settings(guild.id);
  if (!config.enabled || !config.reports) return interaction.reply({ content: 'Les signalements ne sont plus activés sur ce serveur. Contacte directement le staff.', ephemeral: true });
  if (times.length >= 5) return interaction.reply({ content: 'Tu as déjà envoyé plusieurs signalements : le staff les regarde. Réessaie dans quelques minutes.', ephemeral: true });
  await interaction.deferReply({ ephemeral: true });
  const reason = interaction.fields.getTextInputValue('value').trim();
  const message = kind === 'm' ? await guild.channels.cache.get(channelId)?.messages?.fetch(messageId).catch(() => null) || await guild.channels.fetch(channelId).then(c => c.messages.fetch(messageId)).catch(() => null) : null;
  const id = Number(db.prepare('INSERT INTO mod_reports (guild_id, reporter_id, target_id, channel_id, message_id, content, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(guild.id, interaction.user.id, userId, kind === 'm' ? channelId : interaction.channelId, kind === 'm' ? messageId : null, message ? short(message.content, 1000) : null, reason, now).lastInsertRowid);
  const others = kind === 'm' ? db.prepare('SELECT COUNT(*) AS n FROM mod_reports WHERE guild_id = ? AND message_id = ?').get(guild.id, messageId).n - 1 : 0;
  const sent = await tellStaff(guild, reportView(guild, id, { files: message?.attachments?.size || 0, others }), true);
  if (!sent) { db.prepare('DELETE FROM mod_reports WHERE id = ?').run(id); return interaction.editReply('❌ Le signalement n\'a pas pu être envoyé. Contacte directement le staff.'); }
  reportLimit.set(interaction.user.id, [...times, now]);
  if (reportLimit.size > 500) reportLimit.delete(reportLimit.keys().next().value);
  return interaction.editReply('✅ Merci, le staff est prévenu. La personne signalée n\'est pas informée. En cas de danger immédiat, contacte les secours (112).');
}
const REPORT_STATUS = { open: '🔴 À traiter', taken: '🟠 Pris en charge', done: '🟢 Traité', dismissed: '⚪ Classé sans suite' };
function reportView(guild, id, { files = 0, others = 0 } = {}) {
  const r = db.prepare('SELECT * FROM mod_reports WHERE id = ? AND guild_id = ?').get(Number(id), guild.id);
  if (!r) return null;
  const closed = r.status === 'done' || r.status === 'dismissed', previous = history(guild.id, r.target_id).length;
  const embed = new EmbedBuilder().setTitle(`🚨 Signalement n° ${r.id}`).setColor(closed ? '#7F8C8D' : '#E74C3C').setTimestamp(r.created_at)
    .setDescription([`**État :** ${REPORT_STATUS[r.status]}${r.handler_id ? ` par <@${r.handler_id}>` : ''}`, `**Concerne :** <@${r.target_id}> · ${previous} sanction(s) au dossier`, `**Signalé par :** <@${r.reporter_id}>`, r.channel_id ? `**Salon :** <#${r.channel_id}>${r.message_id ? ` · [voir le message](https://discord.com/channels/${guild.id}/${r.channel_id}/${r.message_id})` : ''}` : null, `\n**Explication**\n${short(r.reason, 800)}`, r.content ? `\n**Message signalé**\n>>> ${short(r.content, 1000)}` : null].filter(Boolean).join('\n'));
  const notes = [files && `${files} fichier(s) joint(s)`, others > 0 && `déjà signalé ${others} fois`].filter(Boolean);
  if (notes.length) embed.setFooter({ text: notes.join(' · ') });
  return { embeds: [embed], components: closed ? [] : [
    buttons(...(r.status === 'open' ? [button(`r-take:${r.id}`, 'Je m\'en occupe', '🙋', ButtonStyle.Primary)] : []), button(`file:${r.target_id}`, 'Dossier', '📁'), button(`r-done:${r.id}`, 'Traité', '✅', ButtonStyle.Success), button(`r-dismiss:${r.id}`, 'Sans suite', '🗂️')),
    buttons(button(`r-warn:${r.id}`, 'Avertir', '⚠️', ButtonStyle.Danger), button(`r-timeout:${r.id}`, 'Exclure 1 h', '⏱️', ButtonStyle.Danger), ...(r.message_id ? [button(`r-delete:${r.id}`, 'Supprimer le message', '🗑️', ButtonStyle.Danger)] : []))
  ] };
}

/* ---------- Contestations ---------- */

async function openAppeal(interaction, [guildId, ref]) {
  const no = content => interaction.reply({ content, ephemeral: true });
  const guild = interaction.client.guilds.cache.get(guildId), config = guild && settings(guildId), found = guild && findCase(guildId, ref);
  if (!guild || !config.enabled || !config.appeals) return no('Les contestations ne sont plus ouvertes sur ce serveur.');
  if (!found || found.user_id !== interaction.user.id || found.status !== 'active') return no('Cette sanction n\'est plus dans ton dossier.');
  if (Date.now() - found.at > 30 * DAY) return no('Le délai de 30 jours est passé.');
  if (db.prepare('SELECT 1 FROM mod_appeals WHERE guild_id = ? AND ref = ?').get(guildId, ref)) return no('Tu as déjà contesté cette sanction : le staff te répondra ici.');
  return interaction.showModal(new ModalBuilder().setCustomId(`fx_mod:appeal:${guildId}:${ref}`).setTitle('Contester une sanction').addComponents(new ActionRowBuilder().addComponents(
    new TextInputBuilder().setCustomId('value').setLabel('Pourquoi revoir cette décision ?').setStyle(TextInputStyle.Paragraph).setMinLength(10).setMaxLength(1000).setRequired(true))));
}
async function saveAppeal(interaction, [guildId, ref]) {
  await interaction.deferReply({ ephemeral: true });
  const guild = interaction.client.guilds.cache.get(guildId), found = guild && findCase(guildId, ref);
  if (!found || found.user_id !== interaction.user.id) return interaction.editReply('Cette sanction n\'est plus dans ton dossier.');
  const text = interaction.fields.getTextInputValue('value').trim();
  const { lastInsertRowid: id, changes } = db.prepare('INSERT OR IGNORE INTO mod_appeals (guild_id, user_id, ref, text, created_at) VALUES (?, ?, ?, ?, ?)').run(guildId, interaction.user.id, ref, text, Date.now());
  if (!changes) return interaction.editReply('Tu as déjà contesté cette sanction.');
  const sent = await tellStaff(guild, appealView(guild, id), true);
  if (!sent) { db.prepare('DELETE FROM mod_appeals WHERE id = ?').run(id); return interaction.editReply('❌ Ta demande n\'a pas pu être envoyée. Réessaie plus tard.'); }
  return interaction.editReply('✅ Ta demande est envoyée. Le staff te répondra ici, en message privé.');
}
function appealView(guild, id) {
  const a = db.prepare('SELECT * FROM mod_appeals WHERE id = ? AND guild_id = ?').get(Number(id), guild.id);
  if (!a) return null;
  const c = findCase(guild.id, a.ref), open = a.status === 'open';
  return {
    embeds: [new EmbedBuilder().setTitle(`🙋 Contestation n° ${a.id}`).setColor(open ? '#3498DB' : a.status === 'accepted' ? '#2ECC71' : '#7F8C8D').setTimestamp(a.created_at)
      .setDescription([`**Membre :** <@${a.user_id}>`, c ? `**Sanction :** ${label(c.type)}${c.minutes ? ` (${span(c.minutes)})` : ''}, ${stamp(c.at, 'd')}, par <@${c.moderator_id}>\n**Motif :** ${short(c.reason, 300) || 'non précisé'}` : '**Sanction :** retirée du dossier', `\n**Sa demande**\n>>> ${short(a.text, 1000)}`].join('\n'))
      .setFooter({ text: open ? 'Si possible, la décision revient à quelqu\'un d\'autre que l\'auteur de la sanction.' : a.status === 'accepted' ? 'Acceptée' : 'Refusée' })],
    components: open ? [buttons(button(`a-yes:${a.id}`, 'Accepter et lever', '✅', ButtonStyle.Success), button(`a-no:${a.id}`, 'Refuser', '✖️', ButtonStyle.Danger), button(`file:${a.user_id}`, 'Dossier', '📁'))] : []
  };
}
async function decideAppeal(interaction, id, accepted) {
  const guild = interaction.guild, a = db.prepare("SELECT * FROM mod_appeals WHERE id = ? AND guild_id = ? AND status = 'open'").get(Number(id), guild.id);
  if (!a) return interaction.reply({ content: 'Cette contestation est déjà traitée.', ephemeral: true });
  const c = findCase(guild.id, a.ref);
  if (accepted && c?.type === 'ban' && !interaction.member.permissions.has(F.BanMembers)) return interaction.reply({ content: '❌ Il faut le droit de bannir pour lever un bannissement.', ephemeral: true });
  await interaction.deferUpdate();
  let note = '';
  if (accepted && c) {
    try {
      if (c.type === 'warn') removeCase(guild.id, a.ref);
      if (c.type === 'ban' && c.status === 'active') await guild.bans.remove(a.user_id, `Contestation acceptée par ${interaction.user.username}`).catch(error => { if (error.code !== 10026) throw error; });
      if (c.type === 'timeout' && c.status === 'active') { const member = await guild.members.fetch(a.user_id).catch(() => null); if (member?.isCommunicationDisabled?.()) await member.timeout(null, 'Contestation acceptée'); }
      if (c.type === 'quarantine') note = 'Utilise `/quarantaine remove` pour lui rendre ses rôles.';
    } catch (error) { return interaction.followUp({ content: `❌ La sanction n'a pas pu être levée : ${error.message}`, ephemeral: true }); }
    if (c.ref[0] === 'c') db.prepare("UPDATE mod_cases SET status = 'lifted' WHERE id = ?").run(Number(c.ref.slice(1)));
  }
  db.prepare('UPDATE mod_appeals SET status = ?, handler_id = ? WHERE id = ?').run(accepted ? 'accepted' : 'refused', interaction.user.id, a.id);
  await interaction.editReply(appealView(guild, a.id));
  const user = await interaction.client.users.fetch(a.user_id).catch(() => null);
  const told = await user?.send({ content: accepted ? `✅ **${guild.name}** : ta contestation est acceptée, la sanction est levée.` : `**${guild.name}** : le staff a relu ta demande et maintient sa décision.` }).then(() => true, () => false);
  return interaction.followUp({ content: [`Décision enregistrée${told ? ', le membre est prévenu.' : '. Le membre n\'a pas pu être prévenu en privé.'}`, note].filter(Boolean).join(' '), ephemeral: true });
}

/* ---------- Salon au calme ---------- */

async function calm(channel, { minutes, seconds, message } = {}) {
  const config = settings(channel.guild.id);
  minutes ||= config.calm_minutes; seconds ||= config.calm_slowmode;
  if (typeof channel.setRateLimitPerUser !== 'function') throw new Error('Ce salon n\'a pas de mode lent.');
  const before = db.prepare('SELECT previous FROM calm_channels WHERE channel_id = ?').get(channel.id)?.previous ?? channel.rateLimitPerUser ?? 0, until = Date.now() + minutes * 60000;
  await channel.setRateLimitPerUser(seconds, 'Salon au calme');
  db.prepare('INSERT OR REPLACE INTO calm_channels VALUES (?, ?, ?, ?)').run(channel.id, channel.guild.id, before, until);
  await channel.send({ embeds: [new EmbedBuilder().setTitle('🧊 On se pose un instant').setColor('#5DADE2').setDescription(`${message || config.calm_message}\n\n⏳ Un message toutes les **${seconds} s**, jusqu'à ${stamp(until, 't')}.`)], allowedMentions: { parse: [] } });
}
async function calmEnd(channel, row) {
  row ||= db.prepare('SELECT * FROM calm_channels WHERE channel_id = ?').get(channel.id);
  if (!row) throw new Error('Ce salon n\'est pas au calme.');
  await channel.setRateLimitPerUser(row.previous, 'Fin du calme');
  db.prepare('DELETE FROM calm_channels WHERE channel_id = ?').run(row.channel_id);
  await channel.send({ content: '🌤️ Le salon reprend son rythme normal. Merci à tous.' }).catch(() => null);
}

/* ---------- Boutons, minuteries ---------- */

const askReason = (id, title, value) => new ModalBuilder().setCustomId(`fx_mod:${id}`).setTitle(title).addComponents(new ActionRowBuilder().addComponents(
  new TextInputBuilder().setCustomId('value').setLabel('Motif (le membre le verra)').setValue(short(value, 300)).setStyle(TextInputStyle.Paragraph).setMinLength(3).setMaxLength(500).setRequired(true)));

async function onComponent(interaction) {
  const [, action, ...args] = interaction.customId.split(':'), modal = interaction.isModalSubmit();
  if (action === 'appeal') return modal ? saveAppeal(interaction, args) : openAppeal(interaction, args);
  if (action === 'report' && modal) return saveReport(interaction, args);
  // Tout le reste est réservé au staff
  const { guild, member } = interaction, no = content => interaction.reply({ content, ephemeral: true, allowedMentions: { parse: [] } });
  if (!guild || !isStaff(member)) return no('❌ Réservé au staff.');
  if (action === 'file') {
    const user = await interaction.client.users.fetch(args[0]).catch(() => null);
    return user ? interaction.reply({ embeds: [fileEmbed(guild, user, { forStaff: true })], ephemeral: true }) : no('Ce compte n\'existe plus.');
  }
  if (action === 'invites') {
    if (!member.permissions.has(F.ManageGuild)) return no('❌ Il faut le droit de gérer le serveur.');
    await guild.disableInvites(args[0] === 'off');
    return interaction.reply({ content: args[0] === 'off' ? `⛔ Invitations suspendues par <@${member.id}>. Plus personne ne peut rejoindre le serveur.` : `✅ Invitations rouvertes par <@${member.id}>.`, allowedMentions: { parse: [] } });
  }
  if (action === 'isolate') {
    const target = await guild.members.fetch(args[0]).catch(() => null), problem = target ? targetProblem(guild, member, target, args[0]) : 'Ce membre n\'est plus sur le serveur.';
    if (problem) return no(`❌ ${problem}`);
    await interaction.deferReply({ ephemeral: true });
    const reason = 'Vérification par le staff';
    try { await sanction(guild, target.user, { type: 'quarantine', reason, moderatorId: member.id }, () => isolate(target, reason)); } catch (error) { return interaction.editReply(`❌ ${error.message}`); }
    return interaction.editReply(`☣️ ${target.user.username} est en quarantaine. \`/quarantaine remove\` lui rendra ses rôles.`);
  }
  if (action === 'a-yes' || action === 'a-no') return decideAppeal(interaction, args[0], action === 'a-yes');
  if (!action.startsWith('r-')) return no('Action inconnue.');
  const r = db.prepare('SELECT * FROM mod_reports WHERE id = ? AND guild_id = ?').get(Number(args[0]), guild.id);
  if (!r || r.status === 'done' || r.status === 'dismissed') return no('Ce signalement est déjà traité.');
  if (r.target_id === member.id) return no('❌ Ce signalement te concerne : un autre membre du staff doit s\'en occuper.');
  const close = status => db.prepare('UPDATE mod_reports SET status = ?, handler_id = ? WHERE id = ?').run(status, member.id, r.id);
  if (['r-take', 'r-done', 'r-dismiss'].includes(action)) { close({ 'r-take': 'taken', 'r-done': 'done', 'r-dismiss': 'dismissed' }[action]); return interaction.update(reportView(guild, r.id)); }
  if (action === 'r-delete') {
    await interaction.deferUpdate();
    const deleted = await guild.channels.fetch(r.channel_id).then(c => c.messages.delete(r.message_id)).then(() => true, error => error.code === 10008);
    return interaction.followUp({ content: deleted ? '🗑️ Message supprimé. Sa copie reste dans ce signalement.' : '❌ Le message n\'a pas pu être supprimé.', ephemeral: true });
  }
  const target = await guild.members.fetch(r.target_id).catch(() => null), problem = target ? targetProblem(guild, member, target, r.target_id) : 'Ce membre n\'est plus sur le serveur.';
  if (problem) return no(`❌ ${problem}`);
  if (action === 'r-timeout' && !member.permissions.has(F.ModerateMembers)) return no('❌ Il faut le droit d\'exclure temporairement.');
  if (action === 'r-timeout' && !target.moderatable) return no('❌ Je ne peux pas exclure ce membre.');
  if (!modal) return interaction.showModal(askReason(`${action}:${r.id}`, action === 'r-warn' ? 'Avertir ce membre' : 'Exclure 1 heure', ''));
  await interaction.deferUpdate();
  const reason = interaction.fields.getTextInputValue('value').trim();
  let text;
  try {
    if (action === 'r-warn') { const w = await warn(guild, target.user, reason, member.id, interaction.client.user.id); text = `⚠️ Avertissement donné.${w.escalation ? ` ${w.escalation}` : ''}`; } else { await sanction(guild, target.user, { type: 'timeout', reason, moderatorId: member.id, minutes: 60 }, () => target.timeout(3600000, reason)); text = '⏱️ Membre exclu pendant 1 heure.'; }
  } catch (error) { return interaction.followUp({ content: `❌ ${error.message}`, ephemeral: true }); }
  require('../helpers').sendLog(guild, 'moderation', new EmbedBuilder().setTitle(action === 'r-warn' ? '⚠️ Avertissement après signalement' : '⏱️ Exclusion après signalement').setColor('#FFA500').setDescription(`**Membre :** <@${target.id}>\n**Modérateur :** <@${member.id}>\n**Motif :** ${reason}\n**Signalement :** n° ${r.id}`).setTimestamp());
  close('done');
  await interaction.editReply(reportView(guild, r.id));
  return interaction.followUp({ content: text, ephemeral: true });
}

async function tick(client) {
  for (const row of db.prepare('SELECT * FROM calm_channels WHERE until <= ?').all(Date.now())) {
    const guild = client.guilds.cache.get(row.guild_id), channel = guild?.channels.cache.get(row.channel_id);
    if (!channel) { if (guild) db.prepare('DELETE FROM calm_channels WHERE channel_id = ?').run(row.channel_id); continue; }
    await calmEnd(channel, row).catch(error => console.error('[Calme]', error.message));
  }
}
/** Efface ce qui a dépassé la durée de conservation ; un ban encore en cours reste noté. */
function purge() {
  for (const { guild_id: guildId } of db.prepare("SELECT guild_id FROM feature_config WHERE feature = 'moderation'").all()) {
    const config = settings(guildId), limit = Date.now() - config.keep_months * 30.5 * DAY;
    if (!config.enabled) continue;
    db.prepare("DELETE FROM mod_cases WHERE guild_id = ? AND created_at < ? AND NOT (type = 'ban' AND status = 'active')").run(guildId, limit);
    db.prepare('DELETE FROM warnings WHERE guild_id = ? AND timestamp < ?').run(guildId, Math.floor(limit / 1000));
    for (const table of ['mod_reports', 'mod_appeals']) db.prepare(`DELETE FROM ${table} WHERE guild_id = ? AND created_at < ?`).run(guildId, limit);
  }
}

/** Derniers éléments, pour le dashboard. */
function list(guildId) {
  const warns = db.prepare('SELECT id, user_id, reason, moderator_id, timestamp FROM warnings WHERE guild_id = ? ORDER BY timestamp DESC LIMIT 30').all(guildId).map(w => ({ ref: `w${w.id}`, user_id: w.user_id, type: label('warn'), reason: w.reason, moderator_id: w.moderator_id, status: 'active', at: w.timestamp * 1000 }));
  const cases = db.prepare('SELECT * FROM mod_cases WHERE guild_id = ? ORDER BY created_at DESC LIMIT 30').all(guildId).map(c => ({ ref: `c${c.id}`, user_id: c.user_id, type: label(c.type) + (c.minutes ? ` (${span(c.minutes)})` : ''), reason: c.reason, moderator_id: c.moderator_id, status: c.status, at: c.created_at }));
  const open = table => db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE guild_id = ? AND status IN ('open', 'taken')`).get(guildId).n;
  return { cases: [...warns, ...cases].sort((a, b) => b.at - a.at).slice(0, 30), reports: open('mod_reports'), appeals: open('mod_appeals') };
}

module.exports = { record, sanction, warn, history, fileEmbed, isStaff, targetProblem, onAudit, onJoin, raidState, startReport, onComponent, calm, calmEnd, tick, purge, list, removeCase, settings };
