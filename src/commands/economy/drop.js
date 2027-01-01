/** /drop : les largages réunis en une seule commande (Discord limite le bot à 100 commandes slash). */
const { SlashCommandBuilder } = require('discord.js');
const { getCommandPermission } = require('../../database/db');

const DROPS = {
  argent: { module: require('../../utils/drops/argent'), text: 'Largage de pièces pour le premier qui clique' },
  karma: { module: require('../../utils/drops/karma'), text: 'Largage de karma pour le premier qui clique' },
  xp: { module: require('../../utils/drops/xp'), text: 'Largage d\'XP pour le premier qui clique' },
  objet: { module: require('../../utils/drops/objet'), text: 'Largage d\'un objet de la boutique' },
  evenement: { module: require('../../utils/drops/evenement'), text: 'Largage d\'événement : Halloween, Noël, Pâques…' }
};

const data = new SlashCommandBuilder().setName('drop').setDescription('Lancer un largage dans le salon (staff)').setDMPermission(false);
for (const [name, drop] of Object.entries(DROPS)) data.addSubcommand(sub => { sub.setName(name).setDescription(drop.text); sub.options.push(...drop.module.data.options); return sub; });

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

module.exports = {
  data,
  autocomplete: interaction => DROPS[interaction.options.getSubcommand()].module.autocomplete?.(interaction),
  async execute(interaction) {
    const name = interaction.options.getSubcommand();
    const refused = oldRestriction(interaction, name);
    if (refused) return interaction.reply({ content: `❌ ${refused}`, ephemeral: true });
    return DROPS[name].module.execute(interaction);
  }
};
