const { SlashCommandBuilder } = require('discord.js');
const { askTicketClose } = require('../../utils/ticketHandler');

// Ouverte à tous dans le filtre général : askTicketClose vérifie que la personne fait partie du staff de CE ticket.
module.exports = {
  data: new SlashCommandBuilder()
    .setName('fermer-ticket')
    .setDescription('Staff : fermer le ticket de ce salon, avec une copie dans les logs')
    .setDMPermission(false)
    .addStringOption(o => o.setName('motif').setDescription('Pourquoi le ticket est fermé (noté dans les logs)').setMaxLength(300)),

  execute: interaction => askTicketClose(interaction, interaction.options.getString('motif'))
};
