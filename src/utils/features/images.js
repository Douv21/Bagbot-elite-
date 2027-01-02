/** Salons « images seulement » et fils automatiques. */
const { PermissionFlagsBits } = require('discord.js');
const { db } = require('../../database/db');

const ARCHIVE = [60, 1440, 4320, 10080];
const DEFAULT_NAME = 'Discussion - {pseudo}';

function cleanChannels(list) {
  if (!Array.isArray(list) || list.length > 100) throw new Error('Liste de salons invalide.');
  const seen = new Set();
  return list.map(c => {
    const id = String(c.channel_id || '');
    if (!/^\d{17,20}$/.test(id) || seen.has(id)) throw new Error('Salon invalide ou cité deux fois.');
    seen.add(id);
    const on = (value, fallback) => (value === undefined || value === null ? fallback : value === true || Number(value) === 1 ? 1 : 0);
    const row = {
      channel_id: id, image_only: on(c.image_only, 0), allow_video: on(c.allow_video, 1), create_thread: on(c.create_thread, 1),
      thread_name: String(c.thread_name || '').trim().slice(0, 80), archive_minutes: ARCHIVE.includes(Number(c.archive_minutes)) ? Number(c.archive_minutes) : 1440
    };
    if (!row.image_only && !row.create_thread) throw new Error('Choisissez au moins « Images seulement » ou « Ouvrir un fil ».');
    return row;
  });
}

const typeOk = (type, name, video) => {
  if (type) return type.startsWith('image/') || (video && type.startsWith('video/'));
  return new RegExp(`\\.(png|jpe?g|gif|webp|avif|heic${video ? '|mp4|mov|webm' : ''})$`, 'i').test(name || '');
};
function hasMedia(message, video) {
  const parts = [message, ...(message.messageSnapshots?.values() || [])]; // message transféré : son contenu est dans l'instantané
  return parts.some(m => [...(m.attachments?.values() || [])].some(a => typeOk(a.contentType, a.name, video)) ||
    (m.embeds || []).some(e => e.image || e.data?.type === 'image' || e.data?.type === 'gifv' || (video && (e.video || e.data?.type === 'video'))));
}

/** Fil sous une publication, si le salon le prévoit. */
async function openThread(message, pseudo) {
  if (message.channel.isThread()) return;
  const row = db.prepare('SELECT * FROM autothread_channels WHERE guild_id = ? AND channel_id = ?').get(message.guild.id, message.channel.id);
  if (!row || row.create_thread === 0) return;
  await message.startThread({ name: (row.thread_name || DEFAULT_NAME).replace(/{pseudo}/g, pseudo).slice(0, 100), autoArchiveDuration: row.archive_minutes || 1440, reason: 'Fil automatique' })
    .then(thread => thread.send({ content: `👋 N'hésite pas à réagir ou à discuter ici de la publication de ${pseudo} !`, allowedMentions: { parse: [] } }))
    .catch(error => console.error('[Fils automatiques]', error.message));
}

/** true si le message a été retiré (aucun autre traitement à faire). */
async function handleMessage(message, { wait = 2500 } = {}) {
  if (message.channel.isThread()) return false;
  const row = db.prepare('SELECT * FROM autothread_channels WHERE guild_id = ? AND channel_id = ?').get(message.guild.id, message.channel.id);
  if (!row) return false;
  if (row.image_only === 1) {
    const video = row.allow_video !== 0;
    let ok = hasMedia(message, video);
    if (!ok && /https?:\/\//i.test(message.content || '')) {
      // L'aperçu d'un lien (GIF, image) arrive un peu après le message
      await new Promise(resolve => setTimeout(resolve, wait));
      const fresh = await message.channel.messages.fetch({ message: message.id, force: true, cache: false }).catch(() => null);
      if (!fresh) return true;
      ok = hasMedia(fresh, video);
    }
    if (!ok) {
      const staff = message.member?.permissions.has(PermissionFlagsBits.ManageMessages);
      if (staff) return false; // accepté, mais sans ouvrir de fil
      await message.delete().catch(() => null);
      const warn = await message.channel.send({ content: `<@${message.author.id}> 🖼️ Ce salon est réservé aux images${video ? ' et aux vidéos' : ''}.${row.create_thread !== 0 ? ' Pour discuter, utilise le fil sous chaque image.' : ''}`, allowedMentions: { users: [message.author.id] } }).catch(() => null);
      if (warn) setTimeout(() => warn.delete().catch(() => null), 6000);
      return true;
    }
  }
  // Photo protégée : le fil s'ouvre sous la publication du bot, pas sous l'original qui va disparaître
  if (!require('./photos').willProtect(message)) await openThread(message, message.member?.displayName || message.author.username);
  return false;
}

module.exports = { cleanChannels, handleMessage, openThread, hasMedia, ARCHIVE };
