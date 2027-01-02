/** Point d'entrée des fonctions d'animation : événements, minuteries, boutons, et actions demandées par le dashboard. */
const starboard = require('./starboard');
const qotd = require('./qotd');
const giveaways = require('./giveaways');
const polls = require('./polls');
const voice = require('./voice');
const backup = require('./backup');
const moderation = require('./moderation');
const cooldowns = require('./cooldowns');
const photos = require('./photos');

const safe = (label, task) => Promise.resolve().then(task).catch(error => console.error(`[${label}]`, error.message));

/** À appeler une seule fois, quand le bot est prêt. */
function startFeatures(client) {
  for (const event of ['messageReactionAdd', 'messageReactionRemove']) client.on(event, (reaction, user) => { if (!user.bot) safe('Pépites', () => starboard.onReaction(reaction)); });
  client.on('messageDelete', message => { safe('Pépites', () => starboard.onDelete(message)); safe('Photos', () => photos.onDelete(message)); });
  client.on('messageDeleteBulk', messages => messages.forEach(message => { safe('Pépites', () => starboard.onDelete(message)); safe('Photos', () => photos.onDelete(message)); }));
  client.on('voiceStateUpdate', (before, after) => safe('Vocal', () => voice.onVoice(before, after)));
  setInterval(() => { safe('Concours', () => giveaways.tick(client)); safe('Sondages', () => polls.tick(client)); safe('Calme', () => moderation.tick(client)); }, 15000);
  setInterval(() => { safe('Dossiers', () => moderation.purge()); safe('Délais', () => cooldowns.purge()); }, 6 * 3600000);
  safe('Dossiers', () => moderation.purge());
  let busy = false;
  const slow = async () => { if (busy) return; busy = true; await safe('Question du jour', () => qotd.tick(client)); await safe('Sauvegarde', () => backup.tick()); await safe('Photos', () => photos.tick(client)); busy = false; };
  setInterval(slow, 60000);
  safe('Vocal', () => voice.sweep(client));
  slow();
}

/** Boutons « fx_… ». Renvoie true si l'interaction a été prise en charge. */
async function onComponent(interaction) {
  if (interaction.customId.startsWith('fx_mod:')) {
    try { await moderation.onComponent(interaction); } catch (error) {
      console.error('[Contrôle] Bouton :', error.message);
      const text = { content: '❌ Action impossible pour le moment.', ephemeral: true };
      await (interaction.replied || interaction.deferred ? interaction.followUp(text) : interaction.reply(text)).catch(() => null);
    }
    return true;
  }
  const isVoice = interaction.customId.startsWith('fx_voc:') && (interaction.isButton() || interaction.isModalSubmit() || interaction.isUserSelectMenu?.());
  const handler = isVoice ? null : interaction.customId.startsWith('fx_gw:') ? giveaways : interaction.customId.startsWith('fx_poll:') ? polls : interaction.customId.startsWith('fx_photo:') ? photos : null;
  if (!isVoice && (!handler || !interaction.isButton())) return false;
  try { await (isVoice ? require('../../commands/animation/vocal').onComponent(interaction) : handler.onButton(interaction)); } catch (error) {
    console.error('[Animation] Bouton :', error.message);
    if (!interaction.replied && !interaction.deferred) await interaction.reply({ content: 'Action impossible pour le moment.', ephemeral: true }).catch(() => null);
  }
  return true;
}

/** Actions du dashboard qui ont besoin du bot. */
async function runAction(guild, action, data = {}, userId = null) {
  switch (action) {
    case 'qotd-publish': { const q = await qotd.publish(guild, { manual: true }); return `Publiée dans #${q.channel.name} : ${q.text}`; }
    case 'qotd-generate': return `Ajoutée à la file : ${(await qotd.generate(guild.id)).text}`;
    case 'giveaway-create': return `Concours publié dans #${(await giveaways.create(guild, { ...data, hostId: userId })).channel.name}.`;
    case 'giveaway-end': { const ids = await giveaways.finish(guild, data.id); return ids?.length ? 'Gagnants tirés au sort.' : 'Concours terminé sans gagnant.'; }
    case 'giveaway-reroll': await giveaways.reroll(guild, data.id); return 'Nouveau gagnant tiré au sort.';
    case 'giveaway-cancel': await giveaways.cancel(guild, data.id); return 'Concours annulé.';
    case 'poll-create': return `Sondage publié dans #${(await polls.create(guild, { ...data, authorId: userId })).channel.name}.`;
    case 'poll-end': await polls.finish(guild, data.id); return 'Sondage terminé.';
    case 'voice-create': return `Salon « ${(await voice.createHub(guild, data)).name} » créé et activé. Rejoignez-le pour essayer.`;
    case 'forums-check': {
      const { report, scanAndReopenAllUnlimitedForums } = require('../forums');
      const lines = await report(guild);
      scanAndReopenAllUnlimitedForums(guild.client).catch(error => console.error('[Forums]', error.message));
      return lines;
    }
    case 'member-names': {
      const ids = [...new Set((data.ids || []).filter(id => /^\d{17,20}$/.test(id)))].slice(0, 60);
      return Object.fromEntries(await Promise.all(ids.map(async id => [id, (guild.client.users.cache.get(id) || await guild.client.users.fetch(id).catch(() => null))?.username || null])));
    }
    default: throw new Error('Action inconnue.');
  }
}

module.exports = { startFeatures, onComponent, runAction };
