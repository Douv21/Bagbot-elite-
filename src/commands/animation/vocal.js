/** /vocal : panneau pour régler un vocal à la demande. Réservé à la personne responsable du vocal et au staff. */
const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, UserSelectMenuBuilder, ChannelType } = require('discord.js');
const { control, get, canManage, isStaff, ownedBy, people, ids } = require('../../utils/features/voice');

const S = ButtonStyle;
const row = (...items) => new ActionRowBuilder().addComponents(items);
const names = list => list.slice(0, 15).map(id => `<@${id}>`).join(', ') + (list.length > 15 ? ` et ${list.length - 15} autre(s)` : '');

const WRITE = { nom: ['Renommer le vocal', 'Nouveau nom', 100], limite: ['Nombre de places', 'De 0 (illimité) à 99', 2], qualite: ['Qualité du son', 'En kbps, 64 par défaut', 3] };
const CHOOSE = { inviter: 'Qui veux-tu inviter ?', exclure: 'Qui veux-tu exclure ?', transferer: 'Qui devient responsable ? (présent dans le vocal)' };

function panel(member, channel, note = '', step = null) {
  const voice = get(channel?.id);
  if (!voice) return null;
  const button = (action, label, emoji, style = S.Secondary) => new ButtonBuilder().setCustomId(`fx_voc:${action}:${channel.id}`).setLabel(label).setEmoji(emoji).setStyle(style);
  const here = people(channel), allowed = ids(voice.allowed).filter(id => id !== voice.owner_id), blocked = ids(voice.blocked);
  const embed = new EmbedBuilder().setTitle('🔊 Réglages du vocal').setColor('#7F77DD').setDescription([
    note, note && ' ',
    `**Salon :** ${channel}`, `**Responsable :** <@${voice.owner_id}>`,
    `**Accès :** ${voice.locked ? '🔒 verrouillé' : '🔓 ouvert'}, ${voice.hidden ? '🙈 caché' : '👁️ visible'}`,
    `**Places :** ${here.length} sur ${channel.userLimit || 'illimité'} · **Son :** ${Math.round((channel.bitrate || 64000) / 1000)} kbps`,
    allowed.length && `**Invités :** ${names(allowed)}`, blocked.length && `**Exclus :** ${names(blocked)}`
  ].filter(Boolean).join('\n'));
  const view = components => ({ content: '', embeds: [embed], components, allowedMentions: { parse: [] } });
  const claim = voice.owner_id !== member.id && channel.members.has(member.id) && !channel.members.has(voice.owner_id);
  if (!canManage(member, voice)) return view(claim ? [row(button('reprendre', 'Devenir responsable', '👑', S.Primary))] : []);
  if (CHOOSE[step]) return view([row(new UserSelectMenuBuilder().setCustomId(`fx_voc:${step}:${channel.id}`).setPlaceholder(CHOOSE[step]).setMinValues(1).setMaxValues(1)), row(button('retour', 'Retour', '↩️'))]);
  if (step === 'fermer') return view([row(button('fermer-oui', 'Oui, fermer ce vocal', '🗑️', S.Danger), button('retour', 'Retour', '↩️'))]);
  return view([
    row(button('nom', 'Renommer', '✏️'), button('limite', 'Places', '👥'), button('qualite', 'Qualité du son', '🎧')),
    row(voice.locked ? button('ouvrir', 'Ouvrir', '🔓', S.Success) : button('verrouiller', 'Verrouiller', '🔒'), voice.hidden ? button('montrer', 'Montrer', '👁️', S.Success) : button('cacher', 'Cacher', '🙈')),
    row(button('inviter', 'Inviter', '📨', S.Primary), button('exclure', 'Exclure', '🚫'), button('transferer', 'Changer de responsable', '👑')),
    row(button('fermer', 'Fermer le vocal', '🗑️', S.Danger), ...(claim ? [button('reprendre', 'Devenir responsable', '👑', S.Primary)] : []))
  ]);
}

module.exports = {
  data: new SlashCommandBuilder().setName('vocal').setDescription('Régler ton vocal : nom, places, accès, invités, responsable…').setDMPermission(false)
    .addChannelOption(o => o.setName('salon').setDescription('Staff : le vocal à régler, sans avoir à y entrer').addChannelTypes(ChannelType.GuildVoice)),
  execute(interaction) {
    const { member, guild } = interaction, chosen = interaction.options?.getChannel?.('salon');
    const no = text => interaction.reply({ content: `❌ ${text}`, ephemeral: true });
    const channel = chosen ? guild.channels.cache.get(chosen.id) : [member.voice?.channel, interaction.channel].find(c => get(c?.id)) || ownedBy(guild, member.id);
    if (!get(channel?.id)) return no(chosen ? 'Ce salon n\'est pas un vocal à la demande.' : 'Tu n\'as pas de vocal ouvert. Rejoins d\'abord le salon qui crée les vocaux, puis relance `/vocal`.');
    const voice = get(channel.id), left = channel.members.has(member.id) && !channel.members.has(voice.owner_id);
    if (!canManage(member, voice) && !left) return no('Seuls la personne responsable de ce vocal et le staff peuvent le régler.');
    return interaction.reply({ ...panel(member, channel, voice.owner_id !== member.id && isStaff(member) ? '🛡️ Tu règles ce vocal en tant que staff.' : ''), ephemeral: true });
  },
  /** Boutons, choix de membre et fenêtres du panneau. */
  async onComponent(interaction) {
    const [, action, channelId] = interaction.customId.split(':'), { member, guild } = interaction;
    const channel = guild.channels.cache.get(channelId) || null, gone = { content: '❌ Ce vocal est déjà fermé.', embeds: [], components: [] };
    if (!channel || !get(channel.id)) return interaction.update ? interaction.update(gone) : interaction.reply({ ...gone, ephemeral: true });
    if (interaction.isButton()) {
      if (WRITE[action] && canManage(member, get(channel.id))) {
        const [title, label, max] = WRITE[action];
        return interaction.showModal(new ModalBuilder().setCustomId(`fx_voc:${action}:${channel.id}`).setTitle(title).addComponents(row(
          new TextInputBuilder().setCustomId('value').setLabel(label).setStyle(TextInputStyle.Short).setMaxLength(max).setRequired(true))));
      }
      if (CHOOSE[action] || ['fermer', 'retour'].includes(action)) return interaction.update(panel(member, channel, '', action));
    }
    const value = interaction.isModalSubmit() ? interaction.fields.getTextInputValue('value').trim() : null;
    const target = interaction.isUserSelectMenu?.() ? await guild.members.fetch(interaction.values[0]).catch(() => null) : null;
    await interaction.deferUpdate();
    let note;
    try { note = `✅ ${await control(member, action === 'fermer-oui' ? 'fermer' : action, value, { channel, target })}`; } catch (error) { note = `❌ ${error.message}`; }
    // Fermé depuis le vocal lui-même : le message a disparu avec lui
    return interaction.editReply(panel(member, channel, note) || { content: note, embeds: [], components: [] }).catch(() => null);
  }
};
