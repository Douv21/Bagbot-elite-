const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require('discord.js');
const { db, getTicketOptions, updateTicketPanelById } = require('../database/db');

async function sendOrUpdateTicketPanel(panelId, client, forceResend = false) {
  const panelConfig = db.prepare('SELECT * FROM ticket_panels WHERE id = ?').get(panelId);
  if (!panelConfig) return { success: false, error: "Configuration du panel introuvable." };
  
  const guildId = panelConfig.guild_id;
  let options = getTicketOptions(guildId);
  
  if (panelConfig.allowed_options) {
    try {
      const allowed = JSON.parse(panelConfig.allowed_options);
      if (Array.isArray(allowed) && allowed.length > 0) {
        options = options.filter(opt => allowed.includes(opt.value));
      }
    } catch (e) {}
  }

  if (!panelConfig.channel_id) return { success: false, error: "Aucun salon configuré pour le panel." };

  const guild = client.guilds.cache.get(guildId);
  if (!guild) return { success: false, error: "Guilde introuvable." };

  const channel = await guild.channels.fetch(panelConfig.channel_id).catch(() => null);
  if (!channel) return { success: false, error: "Salon introuvable ou inaccessible." };

  // Créer l'embed
  const embed = new EmbedBuilder()
    .setTitle(panelConfig.title || '🎫 Support / Tickets')
    .setDescription(panelConfig.description || 'Sélectionnez ou cliquez sur le bouton correspondant pour ouvrir un ticket d\'assistance.')
    .setColor(panelConfig.color || '#5865F2')
    .setTimestamp();

  if (panelConfig.thumbnail) {
    embed.setThumbnail(guild.iconURL() || null);
  }

  if (panelConfig.image_url) {
    embed.setImage(panelConfig.image_url);
  }

  // Créer les composants
  let components = [];
  
  if (options.length > 0) {
    if (panelConfig.selector_type === 'buttons') {
      const rows = [];
      let currentRow = new ActionRowBuilder();

      options.forEach((opt, idx) => {
        if (idx > 0 && idx % 5 === 0) {
          rows.push(currentRow);
          currentRow = new ActionRowBuilder();
        }

        let style = ButtonStyle.Primary;
        if (opt.button_style === 'Secondary') style = ButtonStyle.Secondary;
        if (opt.button_style === 'Success') style = ButtonStyle.Success;
        if (opt.button_style === 'Danger') style = ButtonStyle.Danger;

        const button = new ButtonBuilder()
          .setCustomId(`ticket_open_${opt.value}`)
          .setLabel(opt.label)
          .setStyle(style);

        if (opt.emoji) {
          button.setEmoji(opt.emoji);
        }

        currentRow.addComponents(button);
      });

      if (currentRow.components.length > 0) {
        rows.push(currentRow);
      }
      components = rows;
    } else if (panelConfig.selector_type === 'single_button') {
      const button = new ButtonBuilder()
        .setCustomId('ticket_open_button')
        .setLabel('🎫 Ouvrir un ticket')
        .setStyle(ButtonStyle.Primary);
      components = [new ActionRowBuilder().addComponents(button)];
    } else {
      const selectMenu = new StringSelectMenuBuilder()
        .setCustomId('ticket_select')
        .setPlaceholder('Sélectionnez une catégorie pour ouvrir un ticket...');

      const selectOptions = options.map(opt => {
        let desc = opt.menu_description || opt.description || `Ouvrir un ticket pour : ${opt.label}`;
        if (desc.length > 100) desc = desc.substring(0, 97) + '...';
        const item = {
          label: opt.label,
          value: opt.value,
          description: desc
        };
        if (opt.emoji) {
          item.emoji = opt.emoji;
        }
        return item;
      });

      selectMenu.addOptions(selectOptions);
      components = [new ActionRowBuilder().addComponents(selectMenu)];
    }
  }

  let message = null;
  if (panelConfig.message_id) {
    message = await channel.messages.fetch(panelConfig.message_id).catch(() => null);
  }

  // Si forceResend est true, supprimer l'ancien message s'il existe pour renvoyer un tout nouvel embed
  if (forceResend && message) {
    await message.delete().catch(() => null);
    message = null;
  }

  if (message) {
    // Modifier le message existant
    await message.edit({ embeds: [embed], components: components }).catch(async (err) => {
      console.error('Erreur lors de la modification du panel ticket, envoi d\'un nouveau :', err);
      const newMsg = await channel.send({ embeds: [embed], components: components }).catch(console.error);
      if (newMsg) updateTicketPanelById(guildId, panelId, { message_id: newMsg.id });
    });
  } else {
    // Envoyer un TOUT NOUVEAU message dans le salon
    const newMsg = await channel.send({ embeds: [embed], components: components }).catch((err) => {
      console.error("Erreur lors de l'envoi du panel ticket:", err);
    });
    if (newMsg) {
      updateTicketPanelById(guildId, panelId, { message_id: newMsg.id });
    }
  }

  return { success: true };
}

module.exports = { sendOrUpdateTicketPanel };
