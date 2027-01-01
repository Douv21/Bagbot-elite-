/** /drop : tous les largages en une seule commande, sans sous-commande (Discord affiche une ligne par sous-commande). */
const { SlashCommandBuilder, ChannelType } = require('discord.js');
const { getCommandPermission } = require('../../database/db');

const DROPS = {
  argent: { label: '💰 Pièces', module: require('../../utils/drops/argent') },
  karma: { label: '✨ Karma', module: require('../../utils/drops/karma') },
  xp: { label: '⭐ XP', module: require('../../utils/drops/xp') },
  objet: { label: '🎁 Objet de la boutique', module: require('../../utils/drops/objet') },
  evenement: { label: '🎃 Événement (Halloween, Noël, Pâques…)', module: require('../../utils/drops/evenement') }
};
// Options propres à certains largages
const ONLY = { objet: ['objet'], evenement: ['evenement'], salon: ['evenement'], duree: ['evenement'], nom_custom: ['evenement'], emoji_custom: ['evenement'], quantite: ['argent', 'karma', 'xp', 'evenement'], message: ['argent', 'karma', 'xp', 'objet'] };

const data = new SlashCommandBuilder().setName('drop').setDescription('Lancer un largage : pièces, karma, XP, objet ou événement (staff)').setDMPermission(false)
  .addStringOption(o => o.setName('type').setDescription('Ce que tu veux larguer').setRequired(true).addChoices(...Object.entries(DROPS).map(([value, d]) => ({ name: d.label, value }))))
  .addIntegerOption(o => o.setName('quantite').setDescription('Combien (obligatoire pour pièces, karma et XP)').setMinValue(1))
  .addStringOption(o => o.setName('objet').setDescription('Objet de la boutique (pour le type Objet)').setAutocomplete(true))
  .addStringOption(o => o.setName('message').setDescription('Message personnalisé (sauf événement)'))
  .addStringOption(o => o.setName('evenement').setDescription('Événement à fêter (pour le type Événement)').addChoices(
    { name: '🍬 Bonbons (Halloween)', value: 'bonbon' }, { name: '🎁 Cadeaux (Noël)', value: 'cadeau' }, { name: '🍫 Chocolats (Pâques)', value: 'chocolat' }, { name: '💖 Cœurs (St-Valentin)', value: 'coeur' }, { name: '✨ Personnalisé', value: 'custom' }))
  .addChannelOption(o => o.setName('salon').setDescription('Salon du largage (événement seulement)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
  .addIntegerOption(o => o.setName('duree').setDescription('Temps limite en secondes (événement seulement)').setMinValue(5).setMaxValue(3600))
  .addStringOption(o => o.setName('nom_custom').setDescription('Nom de l\'objet (événement personnalisé)'))
  .addStringOption(o => o.setName('emoji_custom').setDescription('Émoji de l\'objet (événement personnalisé)'));

const ids = value => { try { return JSON.parse(value || '[]'); } catch (_) { return []; } };
/** Restrictions posées sur les anciennes commandes (/dropargent…) : gardées tant que /drop n'a pas son propre réglage. */
function oldRestriction(interaction, name) {
  if (getCommandPermission(interaction.guildId, 'drop')) return null;
  const old = getCommandPermission(interaction.guildId, 'drop' + name);
  if (!old) return null;
  if (old.enabled === 0) return 'Ce largage est désactivé sur ce serveur.';
  if (interaction.memberPermissions?.has('ManageGuild')) return null;
  const has = id => interaction.member.roles.cache.has(id), allowed = ids(old.allowed_roles);
  return ids(old.denied_roles).some(has) || (allowed.length && !allowed.some(has)) ? 'Tu n\'as pas le rôle nécessaire pour ce largage.' : null;
}

function problem(interaction, name) {
  const { options } = interaction;
  if (['argent', 'karma', 'xp'].includes(name) && !options.getInteger('quantite')) return 'Indique la **quantité** à larguer.';
  if (name === 'objet' && !options.getString('objet')) return 'Choisis l\'**objet** à larguer.';
  const unused = Object.keys(ONLY).filter(k => options.get(k) && !ONLY[k].includes(name));
  if (unused.length) return `Cette option ne sert pas pour ce type de largage : ${unused.map(k => `**${k}**`).join(', ')}.`;
  return oldRestriction(interaction, name);
}

module.exports = {
  data,
  autocomplete: interaction => DROPS.objet.module.autocomplete(interaction),
  async execute(interaction) {
    const name = interaction.options.getString('type', true), refused = problem(interaction, name);
    if (refused) return interaction.reply({ content: `❌ ${refused}`, ephemeral: true });
    return DROPS[name].module.execute(interaction);
  }
};
