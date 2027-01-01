/**
 * Tickets privés avec le fondateur : seuls le membre et le propriétaire du serveur les voient. Aucun rôle du staff, aucune copie à la
 * fermeture, aucun log du bot, et mentionner le staff n'y donne pas accès.
 */
const { PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, escapeMarkdown } = require('discord.js');
const { db, getTicketOptions, addTicketOption } = require('../database/db');

try { db.prepare('ALTER TABLE ticket_options ADD COLUMN private INTEGER DEFAULT 0').run(); } catch (_) { /* déjà présente */ }
// Gardé un jour après la fermeture : le log « salon supprimé » arrive une fois le ticket effacé
db.prepare('CREATE TABLE IF NOT EXISTS private_tickets (channel_id TEXT PRIMARY KEY, created_at INTEGER NOT NULL)').run();

// Le log « salon créé » peut arriver avant l'enregistrement : le sujet du salon le signale déjà
const TOPIC = '🔒 Échange privé avec le fondateur : invisible pour le reste du staff, sans copie ni log du bot.';

function isPrivateTicket(channelId, channel = null) {
  return channel?.topic === TOPIC || Boolean(db.prepare('SELECT 1 FROM private_tickets WHERE channel_id = ?').get(String(channelId || '')));
}

/** Majorité vérifiée : vérification d'âge réussie auprès du bot, ou rôle donné par le bouton « Certifié » des tickets. */
function isAgeVerified(member) {
  const { certifiedRoles } = require('./roleCleanup');
  return certifiedRoles(member.guild).some(id => member.roles.cache.has(id))
    || Boolean(db.prepare("SELECT 1 FROM age_verifications WHERE guild_id = ? AND user_id = ? AND status = 'verified' AND min_age >= 18 AND estimated_age >= 18").get(member.guild.id, member.id));
}

const ACCESS = ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'AddReactions'].map(name => PermissionFlagsBits[name]);

/** Crée le salon et son message d'accueil. Renvoie le salon. */
async function openPrivateTicket(interaction, option) {
  const { guild, member, user } = interaction, certified = isAgeVerified(member);
  const people = [...new Set([user.id, guild.ownerId])];
  const parent = guild.channels.cache.get(option.category_id);
  const channel = await guild.channels.create({
    // Sans pseudo : les noms de salons restent lisibles dans le journal d'audit de Discord
    name: `${option.emoji && !/[<:\w]/.test(option.emoji) ? option.emoji.trim() : '👑'}・fondateur-${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`,
    type: ChannelType.GuildText,
    parent: parent?.type === ChannelType.GuildCategory ? parent.id : null,
    topic: TOPIC,
    nsfw: certified,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: interaction.client.user.id, allow: [...ACCESS, PermissionFlagsBits.ManageChannels] },
      ...people.map(id => ({ id, allow: ACCESS }))
    ]
  });
  db.prepare('DELETE FROM private_tickets WHERE created_at < ? AND channel_id NOT IN (SELECT channel_id FROM active_tickets)').run(Date.now() - 86400000);
  db.prepare('INSERT OR REPLACE INTO private_tickets VALUES (?, ?)').run(channel.id, Date.now());
  require('../database/db').addActiveTicket(channel.id, guild.id, member.id, option.id);

  const name = `**${escapeMarkdown(member.displayName || user.username)}**`;
  const photos = certified
    ? '📸 **Remerciements :** les fleurs fanent, le chocolat fond… une jolie photo, elle, sera toujours appréciée à sa juste valeur 😏😘 (facultatif, évidemment : le fonda survivra. Difficilement, mais il survivra.)'
    : '🎁 **Remerciements :** les fleurs fanent, le chocolat fond… un gentil mot, un mème ou la photo de ton chat, eux, seront toujours appréciés à leur juste valeur 😄 (facultatif, évidemment : le fonda survivra. Difficilement, mais il survivra.)';
  const embed = new EmbedBuilder().setTitle(`${option.emoji || '👑'} ${option.label}`).setColor('#D4AF37').setTimestamp()
    .setDescription(`${(option.description || 'Bienvenue {user} !').replace(/{user}/g, () => name)}\n\n${photos}`);
  await channel.send({
    content: people.map(id => `<@${id}>`).join(' '), embeds: [embed],
    components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_close').setLabel('Fermer 🔒').setStyle(ButtonStyle.Danger))],
    allowedMentions: { users: people }
  });
  return channel;
}

// --- Ajout depuis le pont MCP ---
function validatePrivateTicket(guild, p) {
  const text = (value, label, max) => {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error(`${label} invalide (${max} caractères maximum).`);
    return value.trim();
  };
  const panel = db.prepare('SELECT * FROM ticket_panels WHERE guild_id = ? AND id = ?').get(guild.id, Number(p.panelId));
  if (!panel) throw new Error('Panneau de tickets introuvable.');
  if (panel.selector_type !== 'single_button') throw new Error('Ce panneau n\'a pas de bouton unique : son message devrait être republié.');
  const value = text(p.value, 'Identifiant', 30);
  if (!/^[a-z0-9_]+$/.test(value)) throw new Error('Identifiant : lettres minuscules, chiffres et _ seulement.');
  if (getTicketOptions(guild.id).some(o => o.value === value)) throw new Error('Cette catégorie de ticket existe déjà.');
  const category = guild.channels.cache.get(String(p.categoryId || ''));
  if (category?.type !== ChannelType.GuildCategory) throw new Error('Catégorie de salons introuvable.');
  const required = guild.roles.cache.get(String(p.requiredRoleId || ''));
  if (!required || required.id === guild.id) throw new Error('Rôle requis introuvable.');
  const me = guild.members.me;
  for (const right of ['ManageChannels', 'ManageRoles']) if (!me?.permissions.has(PermissionFlagsBits[right])) throw new Error('Permission manquante pour le bot : ' + right);
  const allowed = JSON.parse(panel.allowed_options || '[]');
  return { panel, allowed, category, required, value, label: text(p.label, 'Nom', 80), emoji: text(p.emoji, 'Émoji', 20), menu: text(p.menuDescription, 'Description du menu', 100), description: text(p.description, 'Message d\'accueil', 1500) };
}

function summarizePrivateTicket(guild, p) {
  const u = validatePrivateTicket(guild, p);
  return [`Serveur : ${guild.name}`, `• Ajouter le ticket « ${u.emoji} ${u.label} » au panneau « ${u.panel.title} » (#${guild.channels.cache.get(u.panel.channel_id)?.name || 'inconnu'})`,
    `• Menu : ${u.menu}`, `• Pour les membres qui ont le rôle ${u.required.name}`, '• Visible et notifié : le propriétaire du serveur et le membre, personne d\'autre du staff',
    '• Ni copie à la fermeture, ni log du bot', `• Accueil : ${u.description.slice(0, 700)}`].join('\n').slice(0, 1700);
}

function createPrivateTicket(guild, p) {
  const u = validatePrivateTicket(guild, p);
  const id = db.transaction(() => {
    const added = addTicketOption(guild.id, { label: u.label, value: u.value, emoji: u.emoji, category_id: u.category.id, required_role_id: u.required.id, description: u.description, menu_description: u.menu, show_member_button: 0, show_certify_button: 0 }).lastInsertRowid;
    db.prepare('UPDATE ticket_options SET private = 1 WHERE id = ?').run(added);
    // Liste vide : le panneau propose déjà toutes les catégories
    if (u.allowed.length) db.prepare('UPDATE ticket_panels SET allowed_options = ? WHERE id = ?').run(JSON.stringify([...u.allowed, u.value]), u.panel.id);
    return added;
  })();
  return { id: String(id), name: u.label };
}

module.exports = { isPrivateTicket, openPrivateTicket, summarizePrivateTicket, createPrivateTicket, TOPIC };
