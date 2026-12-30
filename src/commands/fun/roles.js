const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const { getRolesCommandPanels } = require('../../database/db');
const { CLEAR_VALUE } = require('../../utils/roleRules');

const parseEmoji = value => {
  const custom = String(value || '').match(/^<(a)?:([a-zA-Z0-9_]+):(\d{17,20})>$/);
  return custom ? { animated: Boolean(custom[1]), name: custom[2], id: custom[3] } : (value || null);
};

/** Reprend un message de menus publié, avec les rôles actuels du membre déjà cochés. */
function buildPanel(record, member) {
  let selectors = [];
  try { selectors = JSON.parse(record.selectors_json || '[]') || []; } catch (_) {}
  const rows = selectors.slice(0, 5).map((sel, index) => {
    const multi = sel.type === 'multi_select';
    const options = (sel.options || []).filter(o => /^\d{17,20}$/.test(o.role_id || '') && member.guild.roles.cache.has(o.role_id)).slice(0, 25);
    if (options.length === 0) return null;
    const owned = options.filter(o => member.roles.cache.has(o.role_id));
    const locked = ['unique_verify', 'verify'].includes(sel.mode) && owned.length > 0;
    const choices = options.map(o => {
      const emoji = parseEmoji(o.emoji);
      return {
        label: String(o.label || 'Rôle').slice(0, 100), value: o.role_id,
        default: multi ? owned.includes(o) : owned[0] === o,
        ...(emoji ? { emoji } : {}),
        ...(o.description ? { description: String(o.description).slice(0, 100) } : {})
      };
    });
    if (sel.allow_clear && sel.mode === 'unique' && choices.length < 25) choices.push({ label: 'Aucun (retirer mon choix)', value: CLEAR_VALUE, emoji: '❌' });
    return new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`myroles_${multi ? 'multi' : 'one'}_${record.message_id}_${index}`)
        .setPlaceholder(String(sel.placeholder || 'Choisir').slice(0, 150))
        .setMinValues(multi ? 0 : 1)
        .setMaxValues(multi ? choices.length : 1)
        .setDisabled(locked)
        .addOptions(choices)
    );
  }).filter(Boolean);
  if (rows.length === 0) return null;
  return {
    embeds: [new EmbedBuilder().setTitle(record.title || 'Mes rôles').setColor(/^#[0-9a-f]{6}$/i.test(record.color || '') ? record.color : '#5865F2').setDescription('Tes rôles actuels sont déjà cochés. Change ce que tu veux, c\'est enregistré tout de suite.\nUn menu grisé est définitif : contacte le staff en cas d\'erreur.')],
    components: rows,
    ephemeral: true
  };
}

module.exports = {
  buildPanel,
  data: new SlashCommandBuilder()
    .setName('roles')
    .setDescription('Modifier ses rôles : profil, messages privés, notifications')
    .setDMPermission(false),
  async execute(interaction) {
    const panels = getRolesCommandPanels(interaction.guildId).slice(0, 5).map(r => buildPanel(r, interaction.member)).filter(Boolean);
    if (panels.length === 0) return interaction.reply({ content: 'Aucun menu de rôles n\'est disponible ici.', ephemeral: true });
    await interaction.reply(panels[0]);
    for (const panel of panels.slice(1)) await interaction.followUp(panel);
  }
};
