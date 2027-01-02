/**
 * Photos protégées : l'originale n'est jamais visible dans le salon. Chaque membre l'ouvre pour lui seul,
 * avec son pseudo et la date en filigrane. Une capture d'écran reste possible : cela dissuade et permet de retrouver l'origine d'une fuite.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const fetch = require('node-fetch');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');
const { db } = require('../../database/db');
const { getFeature } = require('./config');
const { canManage, DAY } = require('./common');

const DIR = path.join(__dirname, '../../../data/photos');
const MAX_SIDE = 1440, MAX_BYTES = 25 * 1024 * 1024, MAX_PIXELS = 60e6, MAX_IMAGES = 10;
const READABLE = /^image\/(png|jpe?g|webp|avif|bmp)$/;

db.exec(`CREATE TABLE IF NOT EXISTS protected_photos (
  id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, message_id TEXT, author_id TEXT NOT NULL,
  caption TEXT, images INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS protected_photo_views (
  photo_id TEXT NOT NULL, user_id TEXT NOT NULL, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, opens INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (photo_id, user_id));`);

const byId = id => db.prepare('SELECT * FROM protected_photos WHERE id = ?').get(String(id));
const byMessage = id => db.prepare('SELECT * FROM protected_photos WHERE message_id = ?').get(String(id));
const fileOf = (id, n) => path.join(DIR, `${id}-${n}.jpg`);
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

// Une seule image traitée à la fois : le serveur a peu de mémoire
let chain = Promise.resolve();
const queued = task => { const run = chain.then(task); chain = run.catch(() => null); return run; };

/** Image redimensionnée et réencodée : les données cachées (lieu, appareil) disparaissent. */
async function normalize(buffer) {
  const image = await loadImage(buffer);
  if (!image.width || !image.height || image.width * image.height > MAX_PIXELS) throw new Error('Image illisible ou trop grande.');
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = createCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.encode('jpeg', 88);
}

/** Filigrane répété en biais sur toute l'image : le rogner ou l'effacer abîme la photo. */
async function watermark(buffer, text) {
  const image = await loadImage(buffer);
  const canvas = createCanvas(image.width, image.height), ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const size = Math.max(13, Math.round(Math.sqrt(image.width * image.height) / 30));
  if (!GlobalFonts.families.length) GlobalFonts.loadFontsFromDir('/usr/share/fonts');
  ctx.font = `bold ${size}px "DejaVu Sans", "Liberation Sans", sans-serif`;
  const width = ctx.measureText(text).width;
  // Sans police installée, le texte serait invisible : mieux vaut ne rien montrer
  if (!(width > size)) throw new Error('Aucune police sur le serveur : filigrane impossible.');
  const reach = Math.hypot(image.width, image.height) / 2, stepX = width + size * 2.2, stepY = size * 4.2;
  ctx.translate(image.width / 2, image.height / 2);
  ctx.rotate(-Math.PI / 7);
  ctx.lineWidth = Math.max(1, size / 9);
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  for (let row = -Math.ceil(reach / stepY); row * stepY < reach; row++) {
    for (let x = -reach - stepX + (row % 2 ? stepX / 2 : 0); x < reach; x += stepX) {
      ctx.strokeText(text, x, row * stepY);
      ctx.fillText(text, x, row * stepY);
    }
  }
  return canvas.encode('jpeg', 85);
}

const markOf = (user, at = new Date()) => `@${user.username} · ${at.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '')}`;

const placeOf = channel => (channel.isThread?.() ? channel.parentId : channel.id);
const isRequired = (config, channel) => config.enabled && config.required_channels.includes(placeOf(channel));
const isAllowed = (config, channel) => config.enabled && [...config.required_channels, ...config.channel_ids].includes(placeOf(channel));
const isImage = a => String(a.contentType || '').startsWith('image/') || (!a.contentType && /\.(png|jpe?g|webp|avif|bmp|heic|heif)$/i.test(a.name || ''));
const isGif = a => a.contentType === 'image/gif' || /\.gif$/i.test(a.name || '');

function messageOf(photo) {
  const gone = { removed: '🗑️ Photo retirée', expired: '⌛ Photo effacée : sa durée est passée' }[photo.status];
  const views = db.prepare('SELECT COUNT(*) AS n FROM protected_photo_views WHERE photo_id = ?').get(photo.id).n;
  const embed = new EmbedBuilder().setColor(gone ? '#747F8D' : '#D4537E').setTitle(gone || `🔒 ${photo.images > 1 ? `${photo.images} photos protégées` : 'Photo protégée'}`)
    .setDescription([`De <@${photo.author_id}>`, photo.caption && !gone ? `\n${photo.caption}` : null].filter(Boolean).join('\n'))
    .setFooter({ text: views ? `Ouverte par ${plural(views, 'membre')}` : 'Pas encore ouverte' });
  const components = gone ? [] : [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`fx_photo:see:${photo.id}`).setLabel(photo.images > 1 ? 'Voir les photos' : 'Voir la photo').setEmoji('👁️').setStyle(ButtonStyle.Primary))];
  return { embeds: [embed], components, allowedMentions: { parse: [] } };
}

const wipe = photo => { for (let n = 0; n < photo.images; n++) fs.rmSync(fileOf(photo.id, n), { force: true }); };

/** Publie des photos protégées. Rien ne reste sur le disque si une étape échoue. */
async function publish(channel, author, attachments, caption) {
  const config = getFeature(channel.guild.id, 'photos');
  if (!attachments.length || attachments.length > MAX_IMAGES) throw new Error(`Entre 1 et ${MAX_IMAGES} images.`);
  for (const a of attachments) {
    if (!READABLE.test(String(a.contentType || '').split(';')[0])) throw new Error('Format non pris en charge : envoie une image JPG, PNG ou WebP.');
    if (a.size > MAX_BYTES || (a.width || 0) * (a.height || 0) > MAX_PIXELS) throw new Error('Image trop lourde : 25 Mo maximum.');
  }
  const now = Date.now();
  const photo = { id: crypto.randomBytes(9).toString('hex'), images: attachments.length, author_id: author.id, caption: String(caption || '').trim().slice(0, 1000) || null, status: 'open' };
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  try {
    for (const [n, a] of attachments.entries()) {
      const response = await fetch(a.url, { timeout: 30000, size: MAX_BYTES });
      if (!response.ok) throw new Error('Image introuvable, renvoie-la.');
      const clean = await queued(async () => normalize(await response.buffer()).catch(() => { throw new Error('Image illisible : essaie en JPG ou PNG.'); }));
      fs.writeFileSync(fileOf(photo.id, n), clean, { mode: 0o600 });
    }
    db.prepare('INSERT INTO protected_photos (id, guild_id, channel_id, author_id, caption, images, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(photo.id, channel.guild.id, channel.id, author.id, photo.caption, photo.images, now, now + config.keep_days * DAY);
    const message = await channel.send(messageOf(photo));
    db.prepare('UPDATE protected_photos SET message_id = ? WHERE id = ?').run(message.id, photo.id);
    return { photo: byId(photo.id), message };
  } catch (error) {
    wipe(photo);
    db.prepare('DELETE FROM protected_photos WHERE id = ?').run(photo.id);
    throw error;
  }
}

async function refresh(client, photo) {
  const channel = client.channels.cache.get(photo.channel_id) || await client.channels.fetch(photo.channel_id).catch(() => null);
  if (photo.message_id) await channel?.messages?.edit(photo.message_id, messageOf(photo)).catch(() => null);
}

/** Efface les fichiers tout de suite. La liste des vues reste jusqu'à la date prévue, au cas où la photo aurait fuité. */
async function remove(client, photo, status = 'removed') {
  wipe(photo);
  db.prepare('UPDATE protected_photos SET status = ?, caption = NULL WHERE id = ?').run(status, photo.id);
  await refresh(client, byId(photo.id));
}

const removeButton = photo => new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`fx_photo:del:${photo.id}`).setLabel(photo.images > 1 ? 'Retirer ces photos' : 'Retirer cette photo').setEmoji('🗑️').setStyle(ButtonStyle.Danger));

const photosIn = message => [...message.attachments.values()].filter(a => isImage(a) && !isGif(a));
const willProtect = message => isRequired(getFeature(message.guild.id, 'photos'), message.channel) && photosIn(message).length > 0;

/** Photo postée normalement dans un salon où la protection est obligatoire. true si le message a été pris en charge. */
async function handleMessage(message) {
  if (!message.guild || message.author.bot || message.webhookId) return false;
  const config = getFeature(message.guild.id, 'photos');
  if (!isRequired(config, message.channel)) return false;
  const all = [...message.attachments.values()], images = photosIn(message);
  if (!images.length) return false;
  const tell = async text => {
    if (await message.author.send({ content: text }).catch(() => null)) return;
    const warn = await message.channel.send({ content: `<@${message.author.id}> ${text}`, allowedMentions: { users: [message.author.id] } }).catch(() => null);
    if (warn) setTimeout(() => warn.delete().catch(() => null), 15000);
  };
  const where = `<#${message.channel.id}>`;
  if (all.length !== images.length) {
    await message.delete().catch(() => null);
    await tell(`🔒 Dans ${where}, les photos sont protégées. Ton message mélangeait des photos et d'autres fichiers : renvoie-les dans deux messages séparés.`);
    return true;
  }
  let result = null, problem = null;
  try { result = await publish(message.channel, message.author, images, message.content); } catch (error) { problem = error.message; }
  await message.delete().catch(error => console.error('[Photos] Original non supprimé :', error.message));
  if (problem) await tell(`🔒 Ta photo dans ${where} n'a pas pu être protégée, elle a donc été retirée. ${problem}`);
  else await require('./images').openThread(result.message, message.member?.displayName || message.author.username);
  // Expliqué une seule fois par membre, à sa première photo
  if (!problem && db.prepare('SELECT COUNT(*) AS n FROM protected_photos WHERE guild_id = ? AND author_id = ?').get(message.guild.id, message.author.id).n === 1) {
    await tell(`🔒 Ta photo dans ${where} est maintenant protégée : chaque membre l'ouvre pour lui seul, avec son pseudo en filigrane. Elle s'efface au bout de ${plural(config.keep_days, 'jour')}. Pour la retirer avant, ouvre-la et appuie sur « Retirer ». Une capture d'écran reste possible.`);
  }
  return true;
}

const opening = new Set();
async function onButton(interaction) {
  const [, action, id] = interaction.customId.split(':'), photo = byId(id);
  const say = content => interaction.reply({ content, ephemeral: true });
  if (!photo || photo.guild_id !== interaction.guildId || photo.status !== 'open') return say('Cette photo n\'est plus disponible.');
  const mine = photo.author_id === interaction.user.id;
  if (action === 'del') {
    if (!mine && !canManage(interaction.member, getFeature(photo.guild_id, 'photos'))) return say('❌ Seul l\'auteur ou le staff peut retirer cette photo.');
    await interaction.deferUpdate();
    await remove(interaction.client, photo);
    return interaction.editReply({ content: '🗑️ C\'est retiré du salon et effacé du serveur.', attachments: [], files: [], components: [] }).catch(() => null);
  }
  if (action !== 'see') return;
  const key = `${photo.id}:${interaction.user.id}`;
  if (opening.has(key)) return say('⏳ La photo arrive.');
  opening.add(key);
  try {
    await interaction.deferReply({ ephemeral: true });
    const config = getFeature(photo.guild_id, 'photos'), now = Date.now(), text = markOf(interaction.user, new Date(now));
    const files = [];
    for (let n = 0; n < photo.images; n++) files.push(new AttachmentBuilder(await queued(() => watermark(fs.readFileSync(fileOf(photo.id, n)), text)), { name: `photo-${n + 1}.jpg` }));
    if (byId(id)?.status !== 'open') return interaction.editReply('Cette photo vient d\'être retirée.');
    // Notée avant l'affichage : aucune ouverture ne peut passer inaperçue
    let first = false;
    if (!mine) {
      first = !db.prepare('SELECT 1 FROM protected_photo_views WHERE photo_id = ? AND user_id = ?').get(photo.id, interaction.user.id);
      db.prepare('INSERT INTO protected_photo_views (photo_id, user_id, first_at, last_at) VALUES (?, ?, ?, ?) ON CONFLICT(photo_id, user_id) DO UPDATE SET last_at = excluded.last_at, opens = opens + 1').run(photo.id, interaction.user.id, now, now);
    }
    await interaction.editReply({
      content: mine ? `🔒 Voici ce que voient les autres, avec leur pseudo à la place du tien. S'efface <t:${Math.floor(Date.now() / 1000) + config.seconds}:R>.`
        : `🔒 Visible par toi seul, à ton nom. Le staff peut voir qui a ouvert cette photo. Ne la partage pas. S'efface <t:${Math.floor(Date.now() / 1000) + config.seconds}:R>.`,
      files, components: mine || canManage(interaction.member, config) ? [removeButton(photo)] : []
    });
    setTimeout(() => interaction.deleteReply().catch(() => null), config.seconds * 1000).unref?.();
    if (first) refresh(interaction.client, photo).catch(() => null);
  } catch (error) {
    console.error('[Photos] Ouverture :', error.message);
    await interaction.editReply({ content: '❌ Impossible d\'ouvrir la photo pour le moment.' }).catch(() => null);
  } finally { opening.delete(key); }
}

/** Liste des vues, pour le staff seulement. */
function viewsText(messageId) {
  const photo = byMessage(messageId);
  if (!photo) return null;
  const views = db.prepare('SELECT * FROM protected_photo_views WHERE photo_id = ? ORDER BY first_at DESC').all(photo.id), at = ms => `<t:${Math.floor(ms / 1000)}:f>`;
  const lines = views.slice(0, 30).map(v => `• <@${v.user_id}> · ${at(v.first_at)}${v.opens > 1 ? ` · ${v.opens} fois, dernière ${at(v.last_at)}` : ''}`);
  return `👁️ **Photo de <@${photo.author_id}>**, ouverte par ${plural(views.length, 'membre')}\n${lines.join('\n') || 'Personne pour le moment.'}${views.length > 30 ? `\n… et ${views.length - 30} de plus.` : ''}`.slice(0, 2000);
}

/** Message supprimé : la photo part avec lui. */
function onDelete(message) {
  const photo = byMessage(message.id);
  if (!photo) return;
  wipe(photo);
  db.prepare('DELETE FROM protected_photo_views WHERE photo_id = ?').run(photo.id);
  db.prepare('DELETE FROM protected_photos WHERE id = ?').run(photo.id);
}

/** /photo rapporte les mêmes points de Star et la même progression de quête qu'une photo postée normalement. */
function reward(channel, userId, client) {
  const { getStarConfig, addStarPoints, incrementQuestProgress } = require('../../database/db');
  const guildId = channel.guild.id, place = placeOf(channel), name = `${channel.name || ''} ${channel.parent?.name || ''}`.toLowerCase();
  for (const [quest, words] of [['photo_selfie', ['selfie']], ['photo_nude', ['nude', 'nsfw', 'hot']], ['photo_outfit', ['outfit', 'tenue', 'fit']]]) if (words.some(w => name.includes(w))) incrementQuestProgress(guildId, userId, quest, channel.id, 1, client);
  const star = getStarConfig(guildId), has = list => String(list || '').split(',').map(c => c.trim()).some(id => id && (id === channel.id || id === place));
  if (star?.is_active !== 1) return;
  if (has(star.nude_channels)) addStarPoints(guildId, userId, star.points_nude ?? 5, 'nude');
  else if (has(star.selfie_channels)) addStarPoints(guildId, userId, star.points_selfie ?? 3, 'selfie');
  else if (channel.nsfw || channel.parent?.nsfw) addStarPoints(guildId, userId, star.points_nsfw ?? 2, 'nsfw');
}

/** Pour /nettoyer-membre : retire les photos protégées d'un membre. Renvoie le nombre de publications retirées. */
async function removeOf(client, guildId, userId, channelIds, since = 0) {
  const known = new Set(channelIds);
  const list = db.prepare("SELECT * FROM protected_photos WHERE guild_id = ? AND author_id = ? AND status = 'open' AND created_at >= ?").all(guildId, userId, since)
    .filter(p => { const channel = client.channels.cache.get(p.channel_id); return known.has(p.channel_id) || (channel && known.has(placeOf(channel))); });
  for (const photo of list) await remove(client, photo);
  return list.length;
}

async function tick(client, now = Date.now()) {
  for (const photo of db.prepare('SELECT * FROM protected_photos WHERE expires_at <= ?').all(now)) {
    if (photo.status === 'open') await remove(client, photo, 'expired');
    db.prepare('DELETE FROM protected_photo_views WHERE photo_id = ?').run(photo.id);
    db.prepare('DELETE FROM protected_photos WHERE id = ?').run(photo.id);
  }
}

module.exports = { reward, willProtect, publish, handleMessage, onButton, viewsText, onDelete, removeOf, tick, removeButton, isAllowed, isRequired, normalize, watermark, markOf, DIR };
