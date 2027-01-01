/**
 * Forums toujours ouverts : Discord ferme un post resté sans message, le bot le rouvre.
 * Un post verrouillé par le staff n'est jamais rouvert : c'est la façon de le fermer pour de bon.
 */
const { PermissionFlagsBits } = require('discord.js');
const { getUnlimitedForums, isModuleEnabled } = require('../database/db');

const FORUM = 15, WEEK = 10080, PAUSE_MS = 1000, TOO_MANY_ACTIVE = 160006;
const REASON = 'Forum toujours ouvert';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const isWatched = thread => thread.parent?.type === FORUM && getUnlimitedForums(thread.guild.id).includes(thread.parentId) && isModuleEnabled(thread.guild.id, 'forums');

/** Rouvre un post et demande à Discord d'attendre 7 jours, le maximum, avant de le refermer. */
const reopen = thread => thread.edit({ archived: false, autoArchiveDuration: WEEK, reason: REASON });

/** Droits qui manquent au bot dans ce forum. */
function missingRights(channel) {
  const rights = channel.permissionsFor(channel.guild.members.me);
  return [['ViewChannel', 'Voir le salon'], ['ReadMessageHistory', 'Voir les anciens messages'], ['ManageThreads', 'Gérer les fils']]
    .filter(([name]) => !rights?.has(PermissionFlagsBits[name])).map(([, label]) => label);
}

/** Tous les posts fermés : Discord les donne par pages de 100. */
async function archivedPosts(channel) {
  const found = new Map();
  let before;
  for (let page = 0; page < 50; page++) {
    const { threads, hasMore } = await channel.threads.fetchArchived({ type: 'public', limit: 100, before }, false);
    const known = found.size;
    for (const thread of threads.values()) found.set(thread.id, thread);
    const last = [...threads.values()].at(-1);
    if (!hasMore || !last || found.size === known) break;
    before = last.archiveTimestamp;
  }
  return [...found.values()];
}

/** Un post vient d'être fermé (par Discord, son auteur ou le staff). */
async function onThreadUpdate(thread) {
  if (!thread.archived || thread.locked || !isWatched(thread)) return false;
  await reopen(thread);
  return true;
}

/** Nouveau post : durée maximale dès le départ. */
async function onThreadCreate(thread) {
  if (isWatched(thread) && thread.autoArchiveDuration !== WEEK) await thread.setAutoArchiveDuration(WEEK, REASON);
}

async function scanForum(channel) {
  const missing = missingRights(channel);
  if (missing.length) { console.error(`[Forums] #${channel.name} : droits manquants (${missing.join(', ')}).`); return 0; }
  let count = 0;
  for (const thread of await archivedPosts(channel)) {
    if (thread.locked) continue;
    try { await reopen(thread); count++; } catch (error) {
      console.error(`[Forums] « ${thread.name} » dans #${channel.name} : ${error.message}`);
      if (error.code === TOO_MANY_ACTIVE) break; // limite de Discord atteinte : inutile d'insister
    }
    await wait(module.exports.PAUSE_MS);
  }
  if (count) console.log(`[Forums] ${count} post(s) rouvert(s) dans #${channel.name}.`);
  return count;
}

let running = null, again = false;
/** Rouvre tous les posts fermés. Un seul passage à la fois ; une demande pendant un passage en lance un second. */
function scanAndReopenAllUnlimitedForums(client) {
  if (running) { again = true; return running; }
  running = (async () => {
    let count = 0;
    do {
      again = false;
      for (const guild of client.guilds.cache.values()) {
        if (!isModuleEnabled(guild.id, 'forums')) continue;
        for (const id of getUnlimitedForums(guild.id)) {
          const channel = await guild.channels.fetch(id).catch(() => null);
          if (channel?.type !== FORUM) continue;
          await scanForum(channel).then(n => { count += n; }, error => console.error(`[Forums] #${channel.name} :`, error.message));
        }
      }
    } while (again);
    return count;
  })().finally(() => { running = null; });
  return running;
}

/** État de chaque forum choisi, pour le dashboard. Ne change rien. */
async function report(guild) {
  const ids = getUnlimitedForums(guild.id);
  if (!ids.length) return ['Aucun forum coché.'];
  const lines = isModuleEnabled(guild.id, 'forums') ? [] : ['⚠️ Le module « Forums Illimités » est éteint : rien n\'est rouvert.'];
  for (const id of ids) {
    const channel = await guild.channels.fetch(id).catch(() => null);
    if (channel?.type !== FORUM) { lines.push(`⚠️ Forum ${id} : introuvable, supprimé ou invisible pour le bot.`); continue; }
    const missing = missingRights(channel);
    if (missing.length) { lines.push(`⚠️ #${channel.name} : il manque au bot le droit ${missing.join(', ')}.`); continue; }
    try {
      const closed = await archivedPosts(channel), locked = closed.filter(t => t.locked).length, waiting = closed.length - locked;
      const active = (await channel.threads.fetchActive(false)).threads.size;
      lines.push(`${waiting ? '⏳' : '✅'} #${channel.name} : ${active} ouvert(s), ${waiting} à rouvrir, ${locked} verrouillé(s) par le staff.`);
    } catch (error) { lines.push(`⚠️ #${channel.name} : ${error.message}`); }
  }
  return lines;
}

module.exports = { scanAndReopenAllUnlimitedForums, onThreadUpdate, onThreadCreate, report, archivedPosts, PAUSE_MS };
