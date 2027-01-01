/** /concours : une seule commande, avec le choix de l'action (créer, liste, tirer au sort, retirage, annuler). */
const { SlashCommandBuilder } = require('discord.js');
const { getFeature } = require('../../utils/features/config');
const { canManage } = require('../../utils/features/common');
const giveaways = require('../../utils/features/giveaways');

const ACTIONS = {
  terminer: { name: '🎉 Tirer au sort maintenant', status: 'open', run: giveaways.finish, done: '🎉 Tirage effectué.' },
  retirage: { name: '🔁 Tirer un autre gagnant', status: 'ended', run: giveaways.reroll, done: '🎉 Nouveau gagnant tiré.' },
  annuler: { name: '❌ Annuler un concours', status: 'open', run: giveaways.cancel, done: 'Concours annulé.' }
};
const line = g => `**n° ${g.id}** · 🎁 ${g.prize} · ${g.entries} participant${g.entries > 1 ? 's' : ''} · ${g.status === 'open' ? `fin <t:${Math.floor(g.ends_at / 1000)}:R>` : g.status === 'ended' ? 'terminé' : 'annulé'}`;
const CHOICES = [{ name: '🎁 Créer un concours', value: 'creer' }, { name: '📋 Voir la liste', value: 'liste' }, ...Object.entries(ACTIONS).map(([value, a]) => ({ name: a.name, value }))];

module.exports = {
  data: new SlashCommandBuilder().setName('concours').setDescription('Créer et gérer les concours').setDMPermission(false)
    .addStringOption(o => o.setName('action').setDescription('Que veux-tu faire ?').setRequired(true).addChoices(...CHOICES))
    .addStringOption(o => o.setName('lot').setDescription('Créer : ce qu\'il y a à gagner').setMaxLength(200))
    .addStringOption(o => o.setName('duree').setDescription('Créer : 30m, 2h, 3j, 1j12h').setMaxLength(20))
    .addIntegerOption(o => o.setName('gagnants').setDescription('Créer : nombre de gagnants (1 par défaut)').setMinValue(1).setMaxValue(20))
    .addRoleOption(o => o.setName('reserve_a').setDescription('Créer : rôle nécessaire pour participer'))
    .addIntegerOption(o => o.setName('numero').setDescription('Gérer : lequel (inutile s\'il n\'y en a qu\'un)').setMinValue(1).setAutocomplete(true)),

  async autocomplete(interaction) {
    if (!canManage(interaction.member, getFeature(interaction.guildId, 'giveaways'))) return interaction.respond([]);
    const typed = String(interaction.options.getFocused() || '').toLowerCase(), wanted = ACTIONS[interaction.options.getString('action')]?.status;
    await interaction.respond(giveaways.list(interaction.guildId).filter(g => (wanted ? g.status === wanted : g.status !== 'cancelled') && `${g.id} ${g.prize}`.toLowerCase().includes(typed))
      .map(g => ({ name: `n° ${g.id} · ${g.prize}${g.status === 'ended' ? ' (terminé)' : ''}`.slice(0, 100), value: g.id })));
  },

  async execute(interaction) {
    const { guild, member, options } = interaction, config = getFeature(guild.id, 'giveaways');
    if (!canManage(member, config)) return interaction.reply({ content: '❌ Tu n\'as pas le droit de gérer les concours.', ephemeral: true });
    await interaction.deferReply({ ephemeral: true });
    const say = content => interaction.editReply({ content: content.slice(0, 2000), allowedMentions: { parse: [] } });
    const chosen = options.getString('action'), lot = options.getString('lot'), duration = options.getString('duree'), action = ACTIONS[chosen], number = options.getInteger('numero');
    try {
      if (action) {
        const possible = giveaways.list(guild.id).filter(g => g.status === action.status);
        if (!number && possible.length !== 1) return say(possible.length ? `Lequel ? Relance la commande avec \`numero\` :\n${possible.map(line).join('\n')}` : '❌ Aucun concours ne correspond à cette action.');
        await action.run(guild, number || possible[0].id);
        return say(action.done);
      }
      if (chosen === 'liste') {
        const all = giveaways.list(guild.id);
        return say(all.length ? `🎁 **Derniers concours**\n${all.slice(0, 10).map(line).join('\n')}` : 'Aucun concours pour l\'instant.');
      }
      if (!lot || !duration) return say(`❌ Pour créer un concours, ajoute ${[!lot && 'le lot (`lot`)', !duration && 'la durée (`duree`, par exemple 2h ou 3j)'].filter(Boolean).join(' et ')}.`);
      const r = await giveaways.create(guild, { channelId: config.channel_id || interaction.channelId, prize: lot, duration, winners: options.getInteger('gagnants') || 1, requiredRoleId: options.getRole('reserve_a')?.id || null, hostId: member.id });
      return say(`🎁 Concours n° ${r.id} publié dans ${r.channel}.`);
    } catch (error) { return say(`❌ ${error.message}`); }
  }
};
