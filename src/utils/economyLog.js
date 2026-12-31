/** Transactions : additionne les mouvements de pièces et de karma, puis envoie un résumé toutes les 5 minutes. */
const { EmbedBuilder } = require('discord.js');
const { setEconomyListener } = require('../database/db');

const SOURCES = { donner: 'Don entre membres', boutique: 'Boutique', casino: 'Casino', coq: 'Combat de coqs', uno: 'Uno', 'mot-cache': 'Mots cachés', ajouter: 'Ajout par le staff', rob: 'Vol', crime: 'Crime', pillerbanque: 'Braquage',
  work: 'Travail', fish: 'Pêche', daily: 'Bonus du jour', deposit: 'Dépôt en banque', withdraw: 'Retrait de la banque', db: 'Quêtes', index: 'Drop ou récompense', guildMemberUpdate: 'Boost du serveur' };
const pending = new Map();
const signed = (n, unit) => `${n > 0 ? '+' : ''}${n.toLocaleString('fr-FR')} ${unit}`;

function record(guildId, userId, source, diff) {
  if (!SOURCES[source] && !/^drop/.test(source)) return; // les petites récompenses des actions (câlin…) feraient trop de bruit
  if (!pending.has(guildId)) pending.set(guildId, new Map());
  const key = userId + ':' + source, rows = pending.get(guildId);
  const row = rows.get(key) || { userId, source, wallet: 0, bank: 0, karma: 0, count: 0 };
  for (const k of ['wallet', 'bank', 'karma']) row[k] += diff[k] || 0;
  row.count++;
  rows.set(key, row);
}

function buildLines(rows) {
  return [...rows].map(r => {
    const parts = [r.wallet && signed(r.wallet, '🪙'), r.bank && signed(r.bank, '🏦'), r.karma && signed(r.karma, '✨')].filter(Boolean);
    return `<@${r.userId}> · **${SOURCES[r.source] || 'Drop'}**${r.count > 1 ? ` (×${r.count})` : ''} : ${parts.join(', ') || 'mise récupérée'}`;
  });
}

function flush(client) {
  const { sendLog } = require('./helpers');
  for (const [guildId, rows] of pending) {
    pending.delete(guildId);
    const guild = client.guilds.cache.get(guildId);
    if (!guild) continue;
    const lines = buildLines(rows.values());
    for (let i = 0; i < lines.length; i += 25) {
      sendLog(guild, 'economy', new EmbedBuilder().setTitle('💰 Transactions').setDescription(lines.slice(i, i + 25).join('\n').slice(0, 4000)).setColor('#F1C40F').setFooter({ text: 'Total des 5 dernières minutes' }).setTimestamp());
    }
  }
}

function startEconomyLog(client) {
  setEconomyListener(record);
  setInterval(() => { try { flush(client); } catch (error) { console.error('[Logs] Transactions :', error); } }, 5 * 60 * 1000).unref();
}

module.exports = { startEconomyLog, record, flush };
