/** /vocal : panneau de boutons pour régler son vocal à la demande. */
const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { control, get } = require('../../utils/features/voice');

const button = (action, label, emoji, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(`fx_voc:${action}`).setLabel(label).setEmoji(emoji).setStyle(style);

function panel(member, note = '') {
  const channel = member.voice?.channel, row = get(channel?.id);
  if (!row) return null;
  const mine = row.owner_id === member.id;
  return {
    embeds: [new EmbedBuilder().setTitle('🔊 Ton vocal').setColor('#7F77DD').setDescription(`${note ? `${note}\n\n` : ''}**Salon :** ${channel}\n**Responsable :** <@${row.owner_id}>\n**Places :** ${channel.userLimit || 'illimitées'}`)],
    components: [
      new ActionRowBuilder().addComponents(button('nom', 'Renommer', '✏️'), button('limite', 'Places', '👥'), button('verrouiller', 'Verrouiller', '🔒', ButtonStyle.Danger), button('ouvrir', 'Ouvrir', '🔓', ButtonStyle.Success)),
      ...(mine ? [] : [new ActionRowBuilder().addComponents(button('reprendre', 'Devenir responsable', '👑', ButtonStyle.Primary))])
    ],
    allowedMentions: { parse: [] }
  };
}
const ASK = { nom: ['Renommer ton vocal', 'Nouveau nom', 100], limite: ['Nombre de places', 'De 0 (illimité) à 99', 2] };

module.exports = {
  data: new SlashCommandBuilder().setName('vocal').setDescription('Régler ton vocal : nom, places, verrouillage').setDMPermission(false),
  execute(interaction) {
    const view = panel(interaction.member);
    return interaction.reply({ ...(view || { content: '❌ Rejoins d\'abord le salon qui crée les vocaux, puis relance `/vocal`.' }), ephemeral: true });
  },
  /** Boutons et fenêtres du panneau. */
  async onComponent(interaction) {
    const action = interaction.customId.split(':')[1];
    if (interaction.isButton() && ASK[action]) {
      const [title, label, max] = ASK[action];
      return interaction.showModal(new ModalBuilder().setCustomId(`fx_voc:${action}`).setTitle(title).addComponents(new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('value').setLabel(label).setStyle(TextInputStyle.Short).setMaxLength(max).setRequired(true))));
    }
    const value = interaction.isModalSubmit() ? interaction.fields.getTextInputValue('value').trim() : null;
    await interaction.deferUpdate();
    let note;
    try {
      if (action === 'limite' && !/^\d{1,2}$/.test(value)) throw new Error('Écris un nombre entre 0 et 99.');
      note = `✅ ${await control(interaction.member, action, value)}`;
    } catch (error) { note = `❌ ${error.message}`; }
    return interaction.editReply(panel(interaction.member, note) || { content: note, embeds: [], components: [] });
  }
};
