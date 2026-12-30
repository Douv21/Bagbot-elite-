const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits, ActionRowBuilder, StringSelectMenuBuilder, UserSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const B = require('../../utils/birthdays');
const { isModuleEnabled } = require('../../database/db');

const when = b => (b.inDays === 0 ? '**aujourd\'hui** 🎉' : b.inDays === 1 ? 'demain' : `dans ${b.inDays} jours`);
const isStaff = interaction => Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild));

/** Une seule commande : tout se choisit dans ce menu, visible seulement par la personne qui l'a ouvert. */
function menu(interaction) {
  const mine = B.getBirthday(interaction.guild.id, interaction.user.id);
  const options = [
    { value: 'definir', emoji: '🎂', label: mine ? 'Modifier ma date' : 'Enregistrer ma date', description: mine ? `Actuellement : ${B.label(mine)}` : 'Le jour et le mois, l\'année si tu veux' },
    { value: 'liste', emoji: '📅', label: 'Prochains anniversaires', description: 'La liste du serveur' },
    { value: 'voir', emoji: '🔎', label: 'Anniversaire d\'un membre', description: 'Choisir un membre' }
  ];
  if (mine) options.push({ value: 'retirer', emoji: '🗑️', label: 'Supprimer ma date', description: 'Tu ne seras plus fêté(e) par le bot' });
  if (isStaff(interaction)) options.push({ value: 'importer', emoji: '📥', label: 'Staff : importer de DraftBot', description: 'Récupérer les dates déjà enregistrées' });
  return new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('bday_menu').setPlaceholder('Que veux-tu faire ?').addOptions(options));
}

const view = (interaction, content, extra = {}) => ({ content, embeds: [], components: [menu(interaction)], allowedMentions: { parse: [] }, ...extra });

function dateForm(mine) {
  return new ModalBuilder().setCustomId('bday_form').setTitle('Mon anniversaire').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('date').setLabel('Jour et mois').setPlaceholder('12/03 ou 12 mars').setStyle(TextInputStyle.Short)
      .setMaxLength(30).setRequired(true).setValue(mine ? `${String(mine.day).padStart(2, '0')}/${String(mine.month).padStart(2, '0')}` : '')),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('annee').setLabel('Année de naissance (facultatif)').setPlaceholder('1985').setStyle(TextInputStyle.Short)
      .setMaxLength(4).setRequired(false).setValue(mine?.year ? String(mine.year) : ''))
  );
}

function listEmbed(guild) {
  const rows = B.upcoming(B.getBirthdays(guild.id)).filter(b => guild.members.cache.has(b.user_id));
  if (!rows.length) return null;
  return new EmbedBuilder().setTitle('🎂 Prochains anniversaires').setColor('#FF69B4')
    .setDescription(rows.slice(0, 20).map(b => `**${B.label(b)}** · <@${b.user_id}> · ${when(b)}`).join('\n'))
    .setFooter({ text: `${rows.length} anniversaire(s) enregistré(s)` });
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('anniversaire')
    .setDescription('Enregistrer ton anniversaire et voir ceux du serveur')
    .setDMPermission(false),

  async execute(interaction) {
    await interaction.reply({ ...view(interaction, '🎂 **Anniversaires**\nChoisis dans le menu.'), ephemeral: true });
  },

  /** Menus et formulaire dont l'identifiant commence par « bday_ ». */
  async handleComponent(interaction) {
    const { guild, user } = interaction;
    if (!guild) return;
    if (!isModuleEnabled(guild.id, 'birthdays')) return interaction.reply({ content: '❌ Les anniversaires sont désactivés sur ce serveur.', ephemeral: true });

    if (interaction.customId === 'bday_form') {
      const typed = interaction.fields.getTextInputValue('date'), year = interaction.fields.getTextInputValue('annee').trim();
      let text;
      try {
        const date = B.findDate(typed);
        if (!date) throw new Error('Date non reconnue. Écris par exemple **12/03** ou **12 mars**.');
        const d = B.setBirthday(guild.id, user.id, date.day, date.month, year || date.year, 'membre');
        text = `🎂 C'est noté : ton anniversaire est le **${B.label(d)}**.${d.year ? '\nTon année de naissance n\'est montrée qu\'au staff, sauf si le message d\'anniversaire affiche l\'âge.' : ''}`;
      } catch (error) {
        text = `❌ ${error.message}`;
      }
      return interaction.update(view(interaction, text));
    }

    if (interaction.customId === 'bday_member') {
      const id = interaction.values[0];
      const row = B.getBirthday(guild.id, id);
      const b = row && B.upcoming([row])[0];
      return interaction.update(view(interaction, b ? `🎂 Anniversaire de <@${id}> : **${B.label(b)}** (${when(b)}).` : `<@${id}> n'a pas enregistré sa date.`));
    }

    if (interaction.customId !== 'bday_menu') return;
    const choice = interaction.values[0];
    if (choice === 'definir') return interaction.showModal(dateForm(B.getBirthday(guild.id, user.id)));
    if (choice === 'retirer') {
      const removed = B.removeBirthday(guild.id, user.id);
      return interaction.update(view(interaction, removed ? '🗑️ Ta date d\'anniversaire est supprimée.' : 'Aucune date enregistrée pour toi.'));
    }
    if (choice === 'voir') {
      const picker = new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId('bday_member').setPlaceholder('Choisis un membre'));
      return interaction.update(view(interaction, '🔎 De quel membre ?', { components: [picker, menu(interaction)] }));
    }
    if (choice === 'liste') {
      const embed = listEmbed(guild);
      return interaction.update(view(interaction, embed ? '' : 'Aucun anniversaire enregistré pour l\'instant.', embed ? { embeds: [embed] } : {}));
    }
    if (!isStaff(interaction)) return interaction.update(view(interaction, '❌ Réservé aux membres qui gèrent le serveur.'));
    B.startImport(interaction);
    return interaction.update(view(interaction, `📥 **Import DraftBot prêt** (${B.IMPORT_MINUTES} minutes)\n\n1. Dans ce salon, tape la commande **/anniversaire liste** de **DraftBot**\n2. Fais défiler **toutes les pages** avec les boutons\n\nJe note les dates au passage. Une date déjà enregistrée ici n'est jamais remplacée.`, { components: [] }));
  }
};
