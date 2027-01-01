const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { db } = require('../../database/db');
const { sendLog } = require('../../utils/helpers');
const { isolate } = require('../../utils/quarantine');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('quarantaine')
    .setDescription('Mettre ou retirer un membre de la quarantaine')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addSubcommand(subcommand =>
      subcommand
        .setName('add')
        .setDescription('Placer un membre en quarantaine')
        .addUserOption(option => option.setName('cible').setDescription('Le membre à isoler').setRequired(true))
        .addStringOption(option => option.setName('raison').setDescription('Raison de la quarantaine').setRequired(false))
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('remove')
        .setDescription('Libérer un membre de la quarantaine')
        .addUserOption(option => option.setName('cible').setDescription('Le membre à libérer').setRequired(true))
    ),
  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();
    const target = interaction.options.getMember('cible');
    const guildId = interaction.guild.id;

    if (!target) {
      return interaction.reply({ content: '❌ Membre introuvable.', ephemeral: true });
    }

    const config = db.prepare('SELECT * FROM quarantine_config WHERE guild_id = ?').get(guildId);
    if (!config || !config.role_id) {
      return interaction.reply({ content: '❌ Le système de quarantaine n\'est pas encore configuré sur ce serveur. Utilisez `/quarantine-config`.', ephemeral: true });
    }

    const qRole = interaction.guild.roles.cache.get(config.role_id);
    if (!qRole) {
      return interaction.reply({ content: '❌ Le rôle de quarantaine configuré n\'existe plus sur le serveur.', ephemeral: true });
    }

    if (subcommand === 'add') {
      const reason = interaction.options.getString('raison') || 'Aucune raison fournie';

      if (target.roles.cache.has(qRole.id)) {
        return interaction.reply({ content: '❌ Ce membre est déjà en quarantaine.', ephemeral: true });
      }

      const { kept } = await isolate(target, reason);
      const warningMsg = kept.length ? `\n⚠️ **Note :** Les rôles suivants n'ont pas pu être retirés (gérés par Discord ou au-dessus de mon rôle) : ${kept.map(n => `\`${n}\``).join(', ')}` : '';

      const embed = new EmbedBuilder()
        .setTitle('☣️ Quarantaine Activée')
        .setDescription(`**Membre isolé :** <@${target.id}> (${target.user.tag})\n**Modérateur :** <@${interaction.user.id}>\n**Raison :** ${reason}${warningMsg}`)
        .setColor('#E74C3C')
        .setTimestamp();

      await interaction.reply({ embeds: [embed] });
      sendLog(interaction.guild, 'moderation', embed);

      require('../../utils/features/moderation').record(interaction.guild, { userId: target.id, type: 'quarantine', reason, moderatorId: interaction.user.id });
    } 
    
    else if (subcommand === 'remove') {
      const botMember = interaction.guild.members.me;

      if (!target.roles.cache.has(qRole.id)) {
        return interaction.reply({ content: '❌ Ce membre n\'est pas en quarantaine.', ephemeral: true });
      }

      // 1. Récupérer les rôles sauvegardés en BDD
      const record = db.prepare('SELECT old_roles FROM quarantined_users WHERE guild_id = ? AND user_id = ?').get(guildId, target.id);
      let oldRoleIds = [];
      if (record && record.old_roles) {
        try {
          oldRoleIds = JSON.parse(record.old_roles) || [];
        } catch (e) {
          console.error('Erreur parse old_roles quarantaine:', e);
        }
      }

      // 2. Filtrer les rôles valides existants toujours sur le serveur
      const validOldRoles = oldRoleIds
        .map(id => interaction.guild.roles.cache.get(id))
        .filter(r => r && r.id !== qRole.id);

      // 3. Obtenir les rôles actuels hors rôle de quarantaine
      const currentRolesExceptQ = target.roles.cache
        .filter(r => r.id !== interaction.guild.id && r.id !== qRole.id);

      // 4. Fusionner rôles actuels + anciens rôles restaurés
      const finalRoleIds = Array.from(new Set([
        ...currentRolesExceptQ.map(r => r.id),
        ...validOldRoles.map(r => r.id)
      ]));

      const unrestoredRoles = [];
      try {
        await target.roles.set(finalRoleIds);
      } catch (err) {
        // En cas d'échec du set global, retirer le rôle quarantaine et réattribuer un par un
        await target.roles.remove(qRole.id).catch(() => null);

        for (const r of validOldRoles) {
          if (!r.managed && r.position < botMember.roles.highest.position) {
            await target.roles.add(r.id).catch(() => {
              unrestoredRoles.push(r.name);
            });
          } else if (!r.managed) {
            unrestoredRoles.push(r.name);
          }
        }
      }

      // Nettoyer la base de données
      db.prepare('DELETE FROM quarantined_users WHERE guild_id = ? AND user_id = ?').run(guildId, target.id);

      let noteMsg = '';
      if (unrestoredRoles.length > 0) {
        noteMsg = `\n⚠️ **Note :** Certains rôles n'ont pas pu être restaurés (permissions insuffisantes ou rôle plus haut que le bot) : ${unrestoredRoles.map(n => `\`${n}\``).join(', ')}`;
      }

      const embed = new EmbedBuilder()
        .setTitle('🕊️ Quarantaine Levée')
        .setDescription(`**Membre libéré :** <@${target.id}> (${target.user.tag})\n**Modérateur :** <@${interaction.user.id}>${noteMsg}`)
        .setColor('#2ECC71')
        .setTimestamp();

      await interaction.reply({ embeds: [embed] });
      sendLog(interaction.guild, 'moderation', embed);
    }
  }
};
