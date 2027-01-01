/** /concours : une seule commande. Avec un lot et une durée elle lance un concours, avec une action elle en gère un, sans rien elle les liste. */
const { SlashCommandBuilder } = require('discord.js');
const { getFeature } = require('../../utils/features/config');
const { canManage } = require('../../utils/features/common');
const giveaways = require('../../utils/features/giveaways');

const ACTIONS = {
  terminer: { name: 'Tirer au sort maintenant', status: 'open', run: giveaways.finish, done: '🎉 Tirage effectué.' },
  retirage: { name: 'Tirer un autre gagnant', status: 'ended', run: giveaways.reroll, done: '🎉 Nouveau gagnant tiré.' },
  annuler: { name: 'Annuler le concours', status: 'open', run: giveaways.cancel, done: 'Concours annulé.' }
};
const line = g => `**n° ${g.id}** · 🎁 ${g.prize} · ${g.entries} participant${g.entries > 1 ? 's' : ''} · ${g.status === 'open' ? `fin <t:${Math.floor(g.ends_at / 1000)}:R>` : g.status === 'ended' ? 'terminé' : 'annulé'}`;
const HELP = '**Lancer un concours :** `/concours` avec `lot` et `duree` (30m, 2h, 3j).\n**En gérer un :** `/concours` avec `action`.';

module.exports = {
  data: new SlashCommandBuilder().setName('concours').setDescription('Lancer un concours (lot + durée), ou en gérer un (action)').setDMPermission(false)
    .addStringOption(o => o.setName('lot').setDescription('Lancer : ce qu\'il y a à gagner').setMaxLength(200))
    .addStringOption(o => o.setName('duree').setDescription('Lancer : 30m, 2h, 3j, 1j12h').setMaxLength(20))
    .addIntegerOption(o => o.setName('gagnants').setDescription('Lancer : nombre de gagnants (1 par défaut)').setMinValue(1).setMaxValue(20))
    .addRoleOption(o => o.setName('reserve_a').setDescription('Lancer : rôle nécessaire pour participer'))
    .addStringOption(o => o.setName('action').setDescription('Gérer un concours existant').addChoices(...Object.entries(ACTIONS).map(([value, a]) => ({ name: a.name, value }))))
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
    const lot = options.getString('lot'), duration = options.getString('duree'), action = ACTIONS[options.getString('action')], number = options.getInteger('numero');
    try {
      if (action) {
        if (lot || duration) return say('❌ Choisis soit un nouveau concours (`lot` et `duree`), soit une `action` sur un concours existant.');
        const possible = giveaways.list(guild.id).filter(g => g.status === action.status);
        if (!number && possible.length !== 1) return say(possible.length ? `Lequel ? Relance la commande avec \`numero\` :\n${possible.map(line).join('\n')}` : '❌ Aucun concours ne correspond à cette action.');
        await action.run(guild, number || possible[0].id);
        return say(action.done);
      }
      if (lot && duration) {
        const r = await giveaways.create(guild, { channelId: config.channel_id || interaction.channelId, prize: lot, duration, winners: options.getInteger('gagnants') || 1, requiredRoleId: options.getRole('reserve_a')?.id || null, hostId: member.id });
        return say(`🎁 Concours n° ${r.id} publié dans ${r.channel}.`);
      }
      if (lot || duration) return say(`❌ Il manque ${lot ? 'la durée (`duree`, par exemple 2h ou 3j)' : 'le lot (`lot`)'}.`);
      if (number) return say('❌ Choisis aussi une `action` pour ce concours.');
      const all = giveaways.list(guild.id);
      return say(`${all.length ? `🎁 **Derniers concours**\n${all.slice(0, 10).map(line).join('\n')}\n\n` : ''}${HELP}`);
    } catch (error) { return say(`❌ ${error.message}`); }
  }
};
