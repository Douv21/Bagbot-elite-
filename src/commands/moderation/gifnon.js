const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const fs = require('fs');
const path = require('path');

const ACTIONS = fs.readdirSync(path.join(__dirname, '../actions')).map(f => f.replace(/\.js$/, '')).sort();

/**
 * Refuse le dernier GIF automatique affiché pour une action : il ne sera plus jamais utilisé.
 */
module.exports = {
  data: new SlashCommandBuilder()
    .setName('gifnon')
    .setDescription('Admin : retirer le dernier GIF automatique d\'une action (il ne reviendra plus)')
    .addStringOption(o => o.setName('action').setDescription('Action dont le dernier GIF ne correspond pas').setRequired(true).setAutocomplete(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),

  async autocomplete(interaction) {
    const q = interaction.options.getFocused().toLowerCase();
    await interaction.respond(ACTIONS.filter(a => a.includes(q)).slice(0, 25).map(a => ({ name: a, value: a })));
  },

  async execute(interaction) {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Réservé aux administrateurs.', ephemeral: true });
    }
    const action = interaction.options.getString('action').toLowerCase().trim();
    const id = require('../../utils/nsfwGifs').banLast(action);
    return interaction.reply({
      content: id
        ? `🚫 Le dernier GIF automatique de /${action} est retiré (${id}). Il ne sera plus utilisé.`
        : `ℹ Aucun GIF automatique récent pour /${action} depuis le dernier redémarrage du bot.`,
      ephemeral: true
    });
  }
};
