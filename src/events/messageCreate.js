const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');
const { getLeveling, updateLeveling, getLevelingConfig, db } = require('../database/db');
const { addXP, sendLog, xpForMessage, isXpIgnoredChannel } = require('../utils/helpers');
const { evaluateMath } = require('../utils/math_eval');

// Cooldowns des gains (XP, pièces, karma) par membre : durée réglable dans le dashboard (xp_cooldown, en secondes)
const xpCooldowns = new Map();

// Traitement anti-spam en mémoire
const spamMap = new Map();
const SPAM_THRESHOLD = 5; // 5 messages
const SPAM_TIME = 3000; // en 3 secondes

// Mots bannis pour l'anti-insulte (exemples standards français)
const BANNED_WORDS = ['merde', 'connard', 'salope', 'fdp', 'putain', 'encule', 'pute'];

module.exports = {
  name: 'messageCreate',
  async execute(message, client) {
    if (!message.guild) return;

    // --- SYSTÈME DE RAPPELS DE BUMPS MULTI-BOT ---
    try {
      const isDisboard = message.author.id === '302050872383242240';
      const isSlashBump = message.interaction && message.interaction.commandName === 'bump';
      
      if (isDisboard || isSlashBump) {
        const botName = isDisboard ? 'disboard' : (message.author ? message.author.username.toLowerCase() : 'bumpbot');

        // Extraction complète du contenu textuel du message et des embeds
        const embeds = message.embeds || [];
        const embedText = embeds.map(e => `${e.title || ''} ${e.description || ''} ${e.fields ? e.fields.map(f => `${f.name} ${f.value}`).join(' ') : ''}`).join(' ').toLowerCase();
        const fullText = `${message.content || ''} ${embedText}`.toLowerCase();

        // 1. Détecter si le message signale un échec, une erreur ou un cooldown
        const isErrorOrCooldown = 
          fullText.includes('veuillez patienter') ||
          fullText.includes('please wait') ||
          fullText.includes('cooldown') ||
          fullText.includes('délai de récupération') ||
          fullText.includes('minutes avant') ||
          fullText.includes('seconds before') ||
          fullText.includes('secondes avant') ||
          fullText.includes('tu dois attendre') ||
          fullText.includes('patienter encore') ||
          fullText.includes('already bumped') ||
          fullText.includes('déjà été bump');

        if (!isErrorOrCooldown) {
          let shouldBump = false;

          // 2. Détecter les mots-clés de succès de bump
          const hasSuccessKeywords = 
            fullText.includes('bump effectué') ||
            fullText.includes('bump done') ||
            fullText.includes('page du serveur') ||
            fullText.includes('server bumped') ||
            fullText.includes('bumped!') ||
            fullText.includes('bumped !') ||
            fullText.includes('voir la fiche') ||
            fullText.includes('disboard.org/server') ||
            fullText.includes('disboard.org') ||
            fullText.includes('salut !');

          if (hasSuccessKeywords || isSlashBump) {
            shouldBump = true;
          }

          if (shouldBump) {
            const nextBump = Math.floor(Date.now() / 1000) + 7200; // 2 heures de cooldown (7200s)
            const nowSec = Math.floor(Date.now() / 1000);

            // Vérifier si un rappel récent a déjà été enregistré pour ce bot dans la dernière minute (évite la ré-exécution sur embeds/édits)
            const existing = db.prepare('SELECT next_bump_at FROM bump_reminders WHERE guild_id = ? AND bot_name = ?').get(message.guild.id, botName);
            
            if (!existing || (existing.next_bump_at - nowSec < 7140)) {
              db.prepare(`
                INSERT OR REPLACE INTO bump_reminders (guild_id, bot_name, next_bump_at, channel_id)
                VALUES (?, ?, ?, ?)
              `).run(message.guild.id, botName, nextBump, message.channel.id);
              
              await message.react('🔔').catch(() => {});
            }
          }
        }
      }
    } catch (e) {
      console.error('Erreur détection Bump:', e);
    }

    if (message.author.bot) return;

    const guildId = message.guild.id;
    const userId = message.author.id;

    // --- SYSTÈME AUTOMATIQUE DE DROPS D'ÉVÉNEMENT (HALLOWEEN, NOËL, PÂQUES...) ---
    try {
      const { getEventDropConfig } = require('../database/db');
      const eventConfig = getEventDropConfig(guildId);

      if (eventConfig && eventConfig.is_active === 1 && (eventConfig.drop_mode === 'message' || !eventConfig.drop_mode)) {
        const allowed = eventConfig.allowed_channels ? eventConfig.allowed_channels.split(',').map(c => c.trim()).filter(Boolean) : [];
        const isChanAllowed = allowed.length === 0 || allowed.includes(message.channel.id) || (message.channel.parentId && allowed.includes(message.channel.parentId));

        if (isChanAllowed) {
          global.lastAutoEventDropChannelMap = global.lastAutoEventDropChannelMap || new Map();
          const lastDropTime = global.lastAutoEventDropChannelMap.get(message.channel.id) || 0;
          const nowSec = Math.floor(Date.now() / 1000);

          // Cooldown minimum de 2 minutes par salon entre deux drops automatiques
          if (nowSec - lastDropTime > 120) {
            const chance = eventConfig.drop_chance !== undefined ? eventConfig.drop_chance : 5;
            if (Math.random() * 100 < chance) {
              global.lastAutoEventDropChannelMap.set(message.channel.id, nowSec);
              const { spawnEventDrop } = require('../utils/eventDropManager');
              spawnEventDrop(message.channel, eventConfig);
            }
          }
        }
      }
    } catch (e) {
      console.error('Erreur drop événement messageCreate:', e);
    }

    // --- ACCÈS DYNAMIQUE SILENCIEUX AUX SUITES PRIVÉES & TICKETS SUR MENTION (PING) ---
    try {
      const { getPrivateSuiteByChannel, getActiveTicket } = require('../database/db');
      const isPrivateSuite = Boolean(getPrivateSuiteByChannel(message.channel.id));
      const isActiveTicket = Boolean(getActiveTicket(message.channel.id));

      const chanName = message.channel.name ? message.channel.name.toLowerCase() : '';
      const isSuiteOrTicket = isPrivateSuite || isActiveTicket || chanName.includes('suite') || chanName.includes('ticket') || chanName.startsWith('👑') || chanName.startsWith('🛋️') || chanName.startsWith('🎫');

      if (isSuiteOrTicket && (message.mentions.roles.size > 0 || message.mentions.members.size > 0)) {
        const rolesToGrant = Array.from(message.mentions.roles.values()).filter(r => !r.managed);
        const membersToGrant = Array.from(message.mentions.members.values()).filter(m => !m.user.bot && m.id !== userId);
        const targets = [...rolesToGrant, ...membersToGrant];

        for (const target of targets) {
          // Attribution silencieuse de l'accès au salon sans aucun message public
          await message.channel.permissionOverwrites.create(target.id, {
            ViewChannel: true,
            SendMessages: true,
            ReadMessageHistory: true,
            EmbedLinks: true,
            AttachFiles: true
          }).catch(() => null);
        }
      }
    } catch (err) {
      console.error('Erreur ping access silencieux suite/ticket:', err);
    }

    // --- SUIVI ET PROGRESSION DES QUÊTES (MESSAGES & PHOTOS) ---
    try {
      const { incrementQuestProgress } = require('../database/db');
      incrementQuestProgress(guildId, userId, 'messages', message.channel.id, 1, client);

      if (message.attachments.size > 0 || message.embeds.some(e => e.image || e.thumbnail)) {
        const cName = message.channel.name ? message.channel.name.toLowerCase() : '';
        const pName = message.channel.parent ? message.channel.parent.name.toLowerCase() : '';
        const fullName = `${cName} ${pName}`;

        if (fullName.includes('selfie')) {
          incrementQuestProgress(guildId, userId, 'photo_selfie', message.channel.id, 1, client);
        }
        if (fullName.includes('nude') || fullName.includes('nsfw') || fullName.includes('hot')) {
          incrementQuestProgress(guildId, userId, 'photo_nude', message.channel.id, 1, client);
        }
        if (fullName.includes('outfit') || fullName.includes('tenue') || fullName.includes('fit')) {
          incrementQuestProgress(guildId, userId, 'photo_outfit', message.channel.id, 1, client);
        }
      }
    } catch (e) {
      console.error('Erreur progression quêtes messageCreate:', e);
    }

    // --- SUIVI DES CONVERSATIONS (LOVE-CALC ÉVOLUTIF) ---
    try {
      const messages = await message.channel.messages.fetch({ limit: 2 }).catch(() => null);
      if (messages && messages.size >= 2) {
        const lastMessages = Array.from(messages.values());
        const previousMsg = lastMessages[1];
        if (previousMsg && !previousMsg.author.bot && previousMsg.author.id !== userId) {
          const { incrementMemberChat } = require('../database/db');
          incrementMemberChat(guildId, userId, previousMsg.author.id);
        }
      }
    } catch (e) {
      console.error('Erreur suivi conversation:', e);
    }

    // --- SYSTÈME DE COMPTAGE (COUNTING) ---
    if (!message.channel.isThread() && !message.system) {
      const countingChan = db.prepare('SELECT * FROM counting_channels WHERE guild_id = ? AND channel_id = ?').get(guildId, message.channel.id);
      if (countingChan) {
        // Ignorer si un choix de Chance de comptage est déjà en cours dans ce salon
        if (global.pendingCountingErrors && Array.from(global.pendingCountingErrors.keys()).some(k => k.startsWith(`${message.channel.id}:`))) {
          return;
        }

        const contentRaw = message.content.trim();
        // Formatage français (suppression des espaces de milliers, remplacement de la virgule par un point)
        const contentStr = contentRaw.replace(/\s+/g, '').replace(',', '.');
        
        let proposedNumber = null;
        if (countingChan.mode === 'math') {
          proposedNumber = evaluateMath(contentRaw);
        } else {
          if (/^-?[0-9.]+$/.test(contentStr)) {
            proposedNumber = parseFloat(contentStr);
          }
        }

        const { incrementCountingStat, getCountingStats, resetCountingStats } = require('../database/db');

        const emojiSuccess = countingChan.emoji_success || '✅';
        const emojiError = countingChan.emoji_error || '❌';
        const emojiHighscore = countingChan.emoji_highscore || '🏆';
        const emojiChance = countingChan.emoji_chance || '🍀';

        const safeEmoji = (emojiStr) => {
          if (!emojiStr || typeof emojiStr !== 'string') return null;
          const trimmed = emojiStr.trim();
          if (!trimmed.includes(':')) return trimmed;
          const match = trimmed.match(/<a?:(\w+):(\d+)>/);
          if (match) return { name: match[1], id: match[2] };
          return null;
        };

        const executeReset = async (reason) => {
          try {
            const stats = getCountingStats(message.channel.id);
            const medals = ['🥇', '🥈', '🥉'];
            let leaderboardText = '*(Aucun chiffre validé dans cette session)*';
            if (stats && stats.length > 0) {
              leaderboardText = stats.map((r, i) => {
                const prefix = medals[i] || `**#${i + 1}**`;
                return `${prefix} <@${r.user_id}> — **${r.count}** nombre${r.count > 1 ? 's' : ''} validé${r.count > 1 ? 's' : ''}`;
              }).join('\n');
            }

            resetCountingStats(message.channel.id);
            const targetResetNumber = (countingChan.start_number !== undefined && countingChan.start_number !== null) ? countingChan.start_number : 0;
            db.prepare('UPDATE counting_channels SET current_number = ?, last_user_id = NULL WHERE channel_id = ?').run(targetResetNumber, message.channel.id);

            const isReverseMode = countingChan.mode === 'reverse' || countingChan.mode === 'reversed' || countingChan.mode === 'inverse' || countingChan.mode === 'countdown';
            const nextNumAfterReset = isReverseMode ? (targetResetNumber - 1) : (targetResetNumber + 1);

            const errorEmbed = new EmbedBuilder()
              .setTitle('💥 ERREUR DE COMPTAGE !')
              .setDescription(`${reason}\n\nLe compteur a été réinitialisé à **${targetResetNumber}** !\n👉 **Le prochain nombre attendu est ${nextNumAfterReset}**.`)
              .addFields({ name: '📊 Classement de la session (Top Participants)', value: leaderboardText })
              .setColor('#E74C3C')
              .setTimestamp();

            const reactEmoji = safeEmoji(emojiError) || '❌';
            await message.react(reactEmoji).catch(() => {});

            await message.channel.send({ embeds: [errorEmbed] }).catch(err => {
              console.error('Erreur envoi message reset embed:', err);
              message.channel.send(`💥 **ERREUR DE COMPTAGE !** ${reason}\nLe compteur a été réinitialisé à **${targetResetNumber}** ! (Prochain nombre: **${nextNumAfterReset}**)`).catch(() => {});
            });
          } catch (err) {
            console.error('Erreur executeReset:', err);
          }
          return false;
        };

        const findUserChanceItem = (gId, uId) => {
          let userItems = db.prepare("SELECT rowid, guild_id, user_id, quantity, item_name FROM inventory WHERE guild_id = ? AND user_id = ? AND quantity > 0").all(gId, uId);
          if (!userItems || userItems.length === 0) {
            userItems = db.prepare("SELECT rowid, guild_id, user_id, quantity, item_name FROM inventory WHERE user_id = ? AND quantity > 0").all(uId);
          }
          if (!userItems || userItems.length === 0) return null;
          return userItems.find(item => {
            const name = (item.item_name || '').toLowerCase();
            return (name.includes('chance') || name.includes('joker')) && (name.includes('comptage') || name.includes('compte') || name.includes('rebours'));
          }) || userItems.find(item => {
            const name = (item.item_name || '').toLowerCase();
            return name.includes('chance') || name.includes('joker');
          });
        };

        const sendCountingErrorEmbed = async (reason) => {
          // Vérifier si l'utilisateur possède une Chance de Comptage dans son inventaire (flexible multi-serveur, sans sensible à la casse/émojis)
          const userChance = findUserChanceItem(guildId, userId);

          if (userChance && userChance.quantity > 0) {
            const reactEmoji = safeEmoji(emojiError) || '❌';
            await message.react(reactEmoji).catch(() => {});

            const promptEmbed = new EmbedBuilder()
              .setTitle(`⚠️ ERREUR DE COMPTAGE !`)
              .setDescription(`${reason}\n\n<@${userId}>, tu possèdes **${userChance.quantity}x ${emojiChance} ${userChance.item_name}** dans ton inventaire !\n\n*Souhaites-tu utiliser 1x Chance pour sauver la session et maintenir le compteur à **${countingChan.current_number}** ?*\n⏰ *Tu as 15 secondes pour faire ton choix.*`)
              .setColor('#F1C40F')
              .setFooter({ text: 'Clique sur le bouton ci-dessous pour utiliser ta chance.' })
              .setTimestamp();

            const btnChanceEmoji = safeEmoji(emojiChance) || '🍀';
            const btnErrorEmoji = safeEmoji(emojiError) || '❌';

            const row = new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId(`counting_use_chance:${message.channel.id}:${userId}`)
                .setLabel(`Utiliser 1x Chance (${userChance.quantity})`)
                .setStyle(ButtonStyle.Success)
                .setEmoji(btnChanceEmoji),
              new ButtonBuilder()
                .setCustomId(`counting_decline_chance:${message.channel.id}:${userId}`)
                .setLabel('Accepter la réinitialisation')
                .setStyle(ButtonStyle.Danger)
                .setEmoji(btnErrorEmoji)
            );

            let promptMsg = await message.reply({ embeds: [promptEmbed], components: [row] }).catch(async (err) => {
              console.warn('Reply direct prompt echoue, tentative fallback channel.send:', err.message);
              return await message.channel.send({ content: `<@${userId}>`, embeds: [promptEmbed], components: [row] }).catch(err2 => {
                console.error('Erreur fallback channel.send prompt Chance:', err2.message);
                return null;
              });
            });

            if (promptMsg) {
              const timerId = setTimeout(async () => {
                try {
                  global.pendingCountingErrors.delete(`${message.channel.id}:${userId}`);
                  await promptMsg.edit({ content: '⏳ *Temps écoulé (15s). La réinitialisation du compteur a été appliquée.*', components: [] }).catch(() => null);
                  await executeReset(reason);
                } catch (_) {}
              }, 15000);

              global.pendingCountingErrors = global.pendingCountingErrors || new Map();
              global.pendingCountingErrors.set(`${message.channel.id}:${userId}`, {
                timerId,
                promptMsg,
                countingChan,
                userChance,
                reason
              });
              return true;
            } else {
              return await executeReset(reason);
            }
          }

          return await executeReset(reason);
        };

        if (proposedNumber === null || isNaN(proposedNumber)) {
          await sendCountingErrorEmbed(`Ce n'est pas un nombre valide (tu as écrit **${contentRaw}**).`);
          return;
        }

          if (countingChan.last_user_id === userId) {
            await sendCountingErrorEmbed(`<@${userId}>, tu ne peux pas compter deux fois de suite !`);
            return;
          }

          const isReverseMode = countingChan.mode === 'reverse' || countingChan.mode === 'reversed' || countingChan.mode === 'inverse' || countingChan.mode === 'countdown';

          let isCorrect = false;
          let nextNumber = 0;
          if (isReverseMode) {
            nextNumber = countingChan.current_number - 1;
            isCorrect = (proposedNumber === nextNumber);
          } else {
            nextNumber = countingChan.current_number + 1;
            isCorrect = (proposedNumber === nextNumber);
          }

          if (isCorrect) {
            incrementCountingStat(message.channel.id, userId);

            let newHighScore = countingChan.high_score;
            let isNewRecord = false;
            if (isReverseMode) {
              const currentProgress = countingChan.start_number - nextNumber;
              if (currentProgress > countingChan.high_score) {
                newHighScore = currentProgress;
                isNewRecord = true;
              }
            } else {
              if (nextNumber > countingChan.high_score) {
                newHighScore = nextNumber;
                isNewRecord = true;
              }
            }

            const reactSuccess = safeEmoji(emojiSuccess) || '✅';
            const reactHighscore = safeEmoji(emojiHighscore) || '🏆';

            if (isReverseMode && nextNumber === 0) {
              await message.react(reactHighscore).catch(() => {});
              
              const stats = getCountingStats(message.channel.id);
              const medals = ['🥇', '🥈', '🥉'];
              let leaderboardText = '*(Aucun chiffre validé dans cette session)*';
              if (stats && stats.length > 0) {
                leaderboardText = stats.map((r, i) => {
                  const prefix = medals[i] || `**#${i + 1}**`;
                  return `${prefix} <@${r.user_id}> — **${r.count}** nombre${r.count > 1 ? 's' : ''} validé${r.count > 1 ? 's' : ''}`;
                }).join('\n');
              }

              resetCountingStats(message.channel.id);
              db.prepare('UPDATE counting_channels SET current_number = start_number, last_user_id = NULL, high_score = ? WHERE channel_id = ?')
                .run(newHighScore, message.channel.id);

              const victoryEmbed = new EmbedBuilder()
                .setTitle('🎉 VICTOIRE ! Le compteur est arrivé à 0 !')
                .setDescription(`Félicitations à tous ! Vous avez réussi à décompter jusqu'à **0** !\nLe compteur repart à **${countingChan.start_number}**.`)
                .addFields({ name: '🏆 Classement des Meilleurs Participants', value: leaderboardText })
                .setColor('#2ECC71')
                .setTimestamp();

              await message.channel.send({ embeds: [victoryEmbed] }).catch(() => {});
            } else {
              if (isNewRecord) {
                await message.react(reactHighscore).catch(() => {});
              } else {
                await message.react(reactSuccess).catch(() => {});
              }
              db.prepare('UPDATE counting_channels SET current_number = ?, last_user_id = ?, high_score = ? WHERE channel_id = ?')
                .run(nextNumber, userId, newHighScore, message.channel.id);
            }
          } else {
            const expected = isReverseMode
              ? (countingChan.current_number - 1) 
              : (countingChan.current_number + 1);
            await sendCountingErrorEmbed(`Le nombre attendu était **${expected}** (tu as écrit **${proposedNumber}**).`);
          }
          return;
        }
      }

    // --- FILTRAGE ET ANONYMISATION DES COMMENTAIRES DE CONFESSIONS ---
    if (message.channel.isThread()) {
      const parentId = message.channel.parentId;
      if (parentId) {
        const confessionChannel = db.prepare('SELECT * FROM confessions WHERE guild_id = ? AND channel_id = ?').get(guildId, parentId);
        if (confessionChannel && confessionChannel.use_thread === 1) {
          // Supprimer le message original pour préserver l'anonymat
          await message.delete().catch(() => null);

          // Renvoyer le message de manière anonyme
          const anonEmbed = new EmbedBuilder()
            .setDescription(message.content)
            .setColor('#8E44AD')
            .setTimestamp();
          
          await message.channel.send({ embeds: [anonEmbed] }).catch(console.error);
          return; // Arrêter le traitement pour éviter le spam/XP sur ce message anonymisé
        }
      }
    }

    // --- CONFESSIONS POSTÉES DIRECTEMENT DANS LE SALON PRINCIPAL DE CONFESSION ---
    if (!message.channel.isThread()) {
      const confessionChan = db.prepare('SELECT * FROM confessions WHERE guild_id = ? AND channel_id = ?').get(guildId, message.channel.id);
      if (confessionChan && message.content && message.content.trim().length > 0) {
        await message.delete().catch(() => null);
        const { handleConfessionSubmission } = require('../utils/confessionHandler');
        await handleConfessionSubmission({
          guild: message.guild,
          channel: message.channel,
          user: message.author,
          text: message.content,
          confessionConfig: confessionChan
        });
        return;
      }
    }

    // --- SYSTÈME D'AUTO-THREAD ---
    try {
      const autothread = db.prepare('SELECT * FROM autothread_channels WHERE guild_id = ? AND channel_id = ?').get(guildId, message.channel.id);
      if (autothread) {
        // Vérifier si le salon est uniquement pour les images
        if (autothread.image_only === 1) {
          const hasImage = message.attachments.size > 0 || message.embeds.some(emb => emb.image || emb.thumbnail || emb.video || emb.type === 'gifv' || emb.type === 'image' || emb.type === 'video');
          const isStaff = message.member && (
            message.member.permissions.has(PermissionFlagsBits.Administrator) ||
            message.member.permissions.has(PermissionFlagsBits.ManageMessages)
          );
          
          if (!hasImage && !isStaff) {
            // Supprimer le message car il n'y a pas d'image
            await message.delete().catch(() => null);
            const warn = await message.channel.send(`<@${userId}> ⚠️ Ce salon est réservé uniquement aux images. Pour en discuter, utilisez le fil de discussion créé sous chaque image.`);
            setTimeout(() => warn.delete().catch(() => {}), 5000);
            return; // Stopper le traitement
          }
        }

        // Créer automatiquement le fil de discussion sous le message (si ce n'est pas déjà un fil)
        if (!message.channel.isThread()) {
          const threadName = `Discussion - ${message.member ? (message.member.displayName || message.author.username) : message.author.username}`;
          const thread = await message.startThread({
            name: threadName,
            autoArchiveDuration: 1440, // 24 heures
            reason: 'Création automatique de fil (Auto-Thread)'
          }).catch(console.error);

          if (thread) {
            await thread.send(`👋 N'hésitez pas à réagir ou à discuter sous le poste de ${message.author} !`).catch(() => null);
          }
        }
      }
    } catch (e) {
      console.error('Erreur Auto-Thread:', e);
    }

    // --- AUTOMODÉRATION ---
    const automod = db.prepare('SELECT * FROM automod_config WHERE guild_id = ?').get(guildId) || {
      anti_link: 0,
      anti_spam: 0,
      anti_massmention: 0,
      anti_badwords: 0,
      bypass_roles: '',
      badwords_list: '',
      spam_max_msgs: 5,
      massmention_limit: 5
    };

    const bypassRoles = automod.bypass_roles ? automod.bypass_roles.split(',').map(r => r.trim()).filter(Boolean) : [];
    const hasBypassRole = message.member ? message.member.roles.cache.some(r => bypassRoles.includes(r.id)) : false;

    // Ignorer l'automodération pour les administrateurs et rôles bypass
    if (message.member && !message.member.permissions.has(PermissionFlagsBits.Administrator) && !hasBypassRole) {
      let violated = false;
      let reason = '';

      // 1. Anti-liens généraux / invitations Discord
      if (automod.anti_link === 1) {
        const inviteRegex = /(discord\.(gg|io|me|li)|discordapp\.com\/invite)\/[a-zA-Z0-9]+/i;
        const linkRegex = /https?:\/\/(www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&//=]*)/gi;
        if (inviteRegex.test(message.content) || linkRegex.test(message.content)) {
          violated = true;
          reason = 'Envoi de liens ou d\'invitations non autorisé';
        }
      }

      // 2. Anti-insultes
      if (!violated && automod.anti_badwords === 1) {
        const customWords = automod.badwords_list ? automod.badwords_list.split(',').map(w => w.trim().toLowerCase()).filter(Boolean) : [];
        const allBadwords = [...BANNED_WORDS, ...customWords];
        const messageContentLower = message.content.toLowerCase();
        if (allBadwords.some(word => messageContentLower.includes(word))) {
          violated = true;
          reason = 'Utilisation de langage inapproprié (mots interdits)';
        }
      }

      // 3. Anti-Mass Mentions
      if (!violated && automod.anti_massmention === 1) {
        const limit = automod.massmention_limit || 5;
        if (message.mentions.users.size > limit) {
          violated = true;
          reason = `Mentions excessives (> ${limit} utilisateurs)`;
        }
      }

      // 4. Anti-Spam
      if (!violated && automod.anti_spam === 1) {
        const now = Date.now();
        if (!spamMap.has(userId)) {
          spamMap.set(userId, []);
        }
        const userMessages = spamMap.get(userId);
        userMessages.push(now);

        const activeMessages = userMessages.filter(timestamp => now - timestamp < SPAM_TIME);
        spamMap.set(userId, activeMessages);

        const spamThreshold = automod.spam_max_msgs || 5;
        if (activeMessages.length > spamThreshold) {
          violated = true;
          reason = 'Spam de messages trop rapide';
        }
      }

      // Traiter la violation d'automod
      if (violated) {
        await message.delete().catch(() => {});
        const warnEmbed = new EmbedBuilder()
          .setTitle('⚠️ Automodération')
          .setDescription(`<@${userId}>, votre message a été supprimé.\nRaison : **${reason}**`)
          .setColor('#FF0000')
          .setTimestamp();
        
        message.channel.send({ content: `<@${userId}>`, embeds: [warnEmbed] })
          .then(msg => setTimeout(() => msg.delete().catch(() => {}), 5000))
          .catch(console.error);

        // Enregistrer l'avertissement dans la base de données
        try {
          db.prepare('INSERT INTO warnings (guild_id, user_id, reason, moderator_id, timestamp) VALUES (?, ?, ?, ?, ?)')
            .run(guildId, userId, `Auto-moderation: ${reason}`, client.user.id, Math.floor(Date.now() / 1000));
        } catch (e) {
          console.error('Erreur enregistrement warn automod:', e);
        }

        // Enregistrer la sanction/log
        const logEmbed = new EmbedBuilder()
          .setTitle('🛡️ Automod - Message Supprimé')
          .setDescription(`**Utilisateur :** <@${userId}> (${message.author.tag})\n**Raison :** ${reason}\n**Contenu :** \`\`\`${message.content.substring(0, 1000)}\`\`\``)
          .setColor('#FF8C00')
          .setTimestamp();
        
        sendLog(message.guild, 'moderation', logEmbed);
        return; // Ne pas donner d'XP si automod s'applique
      }
    }

    // Assurer l'existence des enregistrements en base de données
    getLeveling(guildId, userId);
    
    // Incrémenter le total de messages
    db.prepare('UPDATE leveling SET total_messages = total_messages + 1 WHERE guild_id = ? AND user_id = ?').run(guildId, userId);

    // --- SYSTÈME "STAR DE LA SEMAINE" (POINTS HEBDOMADAIRES) ---
    try {
      const { getStarConfig, addStarPoints } = require('../database/db');
      const starConfig = getStarConfig(guildId);

      if (starConfig && starConfig.is_active === 1) {
        const selfieChannels = starConfig.selfie_channels ? starConfig.selfie_channels.split(',').map(c => c.trim()).filter(Boolean) : [];
        const nudeChannels = starConfig.nude_channels ? starConfig.nude_channels.split(',').map(c => c.trim()).filter(Boolean) : [];

        const hasMedia = message.attachments.size > 0 || message.embeds.some(emb => emb.image || emb.thumbnail || emb.video || emb.type === 'gifv' || emb.type === 'image' || emb.type === 'video');

        const currentChanId = message.channel.id;
        const parentChanId = message.channel.parentId || null;

        const isNudeMatch = nudeChannels.includes(currentChanId) || (parentChanId && nudeChannels.includes(parentChanId));
        const isSelfieMatch = selfieChannels.includes(currentChanId) || (parentChanId && selfieChannels.includes(parentChanId));

        let category = 'normal';
        let pointsToAdd = starConfig.points_normal ?? 1;

        if (isNudeMatch) {
          if (hasMedia || nudeChannels.length > 0) {
            category = 'nude';
            pointsToAdd = starConfig.points_nude ?? 5;
          }
        } else if (isSelfieMatch) {
          if (hasMedia || selfieChannels.length > 0) {
            category = 'selfie';
            pointsToAdd = starConfig.points_selfie ?? 3;
          }
        } else if (message.channel.nsfw || (message.channel.parent && message.channel.parent.nsfw)) {
          category = 'nsfw';
          pointsToAdd = starConfig.points_nsfw ?? 2;
        }

        addStarPoints(guildId, userId, pointsToAdd, category);
      }
    } catch (e) {
      console.error('Erreur points Star de la Semaine:', e);
    }

    // Gérer l'incrémentation NSFW et récompenses
    let nsfwRewardXp = 0;
    let nsfwRewardMoney = 0;
    if (message.channel.nsfw || message.channel.parent?.nsfw) {
      db.prepare('UPDATE leveling SET nsfw_messages = nsfw_messages + 1 WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
      const lvlConfig = getLevelingConfig(guildId);
      nsfwRewardXp = lvlConfig.nsfw_xp_reward || 0;
      nsfwRewardMoney = lvlConfig.nsfw_money_reward || 0;
    }

    // --- GAIN D'XP, KARMA ET ARGENT (LEVELING TEXTE) ---
    // Pas de gain dans les salons exclus, ni pendant le cooldown du membre (réglable, très court par défaut)
    const gainConfig = getLevelingConfig(guildId);
    const cooldownMs = Math.max(0, Number(gainConfig.xp_cooldown ?? 3)) * 1000;
    const cooldownKey = `${guildId}:${userId}`;
    const lastGain = xpCooldowns.get(cooldownKey) || 0;
    const canGain = !isXpIgnoredChannel(gainConfig, message.channel) && Date.now() - lastGain >= cooldownMs;
    if (canGain) xpCooldowns.set(cooldownKey, Date.now());
    if (xpCooldowns.size > 5000) {
      for (const [k, t] of xpCooldowns) if (Date.now() - t > 10 * 60 * 1000) xpCooldowns.delete(k);
    }

    if (canGain) {
      const lvlConfig = gainConfig;
      const { getMemberRoleMultipliers } = require('../database/db');
      const multipliers = getMemberRoleMultipliers(guildId, message.member);

      // Gain d'XP selon la longueur du message (avec multiplicateur Rôle Booster)
      const finalXp = Math.round(xpForMessage(lvlConfig, message) * multipliers.xp_multiplier);
      await addXP(message.guild, message.member, finalXp, message.channel);

      // Gain d'Argent (Solde) (avec multiplicateur Rôle Booster)
      const minMoney = lvlConfig.money_min ?? 2;
      const maxMoney = lvlConfig.money_max ?? 5;
      const moneyRange = Math.max(1, maxMoney - minMoney + 1);
      const randomMoney = Math.floor(Math.random() * moneyRange) + minMoney;

      const totalMoney = Math.round((randomMoney + nsfwRewardMoney) * multipliers.money_multiplier);
      
      // Assurer l'existence de la table economy pour l'utilisateur
      db.prepare('INSERT OR IGNORE INTO economy (guild_id, user_id) VALUES (?, ?)').run(guildId, userId);
      
      // Gain de Karma configurable (avec multiplicateur Rôle Booster)
      const minKarma = lvlConfig.karma_min ?? 1;
      const maxKarma = lvlConfig.karma_max ?? 3;
      const karmaRange = Math.max(1, maxKarma - minKarma + 1);
      const randomKarma = Math.floor(Math.random() * karmaRange) + minKarma;
      const finalKarma = Math.round(randomKarma * multipliers.karma_multiplier);

      db.prepare(`
        UPDATE economy 
        SET wallet = wallet + ?, karma = karma + ?
        WHERE guild_id = ? AND user_id = ?
      `).run(totalMoney, finalKarma, guildId, userId);

      // Appliquer le bonus d'XP NSFW éventuel
      if (nsfwRewardXp > 0) {
        const finalNsfwXp = Math.round(nsfwRewardXp * multipliers.xp_multiplier);
        await addXP(message.guild, message.member, finalNsfwXp, message.channel);
      }

    }

    // Le jeu des lettres n'est pas soumis au cooldown ni aux salons sans XP
    {
      // --- JEU DE DEVINETTE (RECHERCHE DE LETTRE) ---
      const game = db.prepare('SELECT * FROM game_config WHERE guild_id = ? AND is_active = 1').get(guildId);
      if (game) {
        let allowedChans = [];
        try {
          allowedChans = game.allowed_channels ? JSON.parse(game.allowed_channels) : [];
        } catch (e) {}

        const currentChanId = message.channel.id;
        const parentChanId = message.channel.parentId || null;
        const isAllowed = allowedChans.length === 0 || allowedChans.includes(currentChanId) || (parentChanId && allowedChans.includes(parentChanId));

        if (isAllowed) {
          const chance = (game.appearance_chance !== undefined && game.appearance_chance !== null) ? game.appearance_chance : 15;
          if (Math.random() * 100 < chance) {
          const phrase = game.secret_phrase.toUpperCase();
          // Trouver toutes les lettres uniques de A à Z
          const allLetters = [...new Set(phrase.replace(/[^A-Z]/g, ''))];
          
          if (allLetters.length > 0) {
            const userRecord = db.prepare('SELECT unlocked_letters FROM user_letters WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
            const unlocked = userRecord ? userRecord.unlocked_letters.split('') : [];
            
            const remainingLetters = allLetters.filter(l => !unlocked.includes(l));
            
            if (remainingLetters.length > 0) {
              const newLetter = remainingLetters[Math.floor(Math.random() * remainingLetters.length)];
              unlocked.push(newLetter);
              
              db.prepare('INSERT OR REPLACE INTO user_letters (guild_id, user_id, unlocked_letters) VALUES (?, ?, ?)')
                .run(guildId, userId, unlocked.join(''));

              // Réagir au message de l'utilisateur avec l'émoji configuré
              if (game.letter_emoji) {
                let emojiToReact = game.letter_emoji.trim();
                const match = emojiToReact.match(/<?a?:?([a-zA-Z0-9_]+):(\d+)>?/);
                if (match) {
                  const emojiId = match[2];
                  let foundEmoji = message.guild.emojis.cache.get(emojiId);
                  if (!foundEmoji) {
                    const fetchedEmojis = await message.guild.emojis.fetch().catch(() => null);
                    if (fetchedEmojis) {
                      foundEmoji = fetchedEmojis.get(emojiId);
                    }
                  }
                  emojiToReact = foundEmoji || `${match[1]}:${match[2]}`;
                } else if (emojiToReact.startsWith(':') && emojiToReact.endsWith(':')) {
                  const cleanedName = emojiToReact.slice(1, -1);
                  let foundEmoji = message.guild.emojis.cache.find(e => e.name === cleanedName);
                  if (!foundEmoji) {
                    const fetchedEmojis = await message.guild.emojis.fetch().catch(() => null);
                    if (fetchedEmojis) {
                      foundEmoji = fetchedEmojis.find(e => e.name === cleanedName);
                    }
                  }
                  if (foundEmoji) {
                    emojiToReact = foundEmoji;
                  }
                }
                message.react(emojiToReact).catch(err => {
                  console.warn(`Impossible de réagir avec l'émoji ${game.letter_emoji}:`, err.message);
                  message.react('🔍').catch(() => {});
                });
              }
              
              const { generateSensualText } = require('../utils/aiActionHelper');
              const aiDescription = await generateSensualText(`Félicite chaleureusement le membre <@${userId}> d'avoir découvert la lettre "${newLetter}" dans le jeu du Mot Caché. Fais une phrase très sensuelle, complice et torride, adaptée à un serveur adulte.`, 300, guildId, message.member);

              const gameEmbed = new EmbedBuilder()
                .setTitle('🍑 Lettre Trouvée !')
                .setDescription(aiDescription || `🔥 Bravo ! Tu as découvert la lettre **${newLetter}** du mot/phrase secret.\nUtilise \`/mot-cache\` pour voir tes lettres trouvées !`)
                .setColor('#E74C3C')
                .setTimestamp();
              
              // Trouver le salon d'annonce cible (le salon de victoire ou par défaut le salon de la discussion)
              let targetAnnounceChannel = message.channel;
              if (game.announce_channel && game.announce_channel !== 'dm') {
                const customChan = message.guild.channels.cache.get(game.announce_channel);
                if (customChan) targetAnnounceChannel = customChan;
              }

              // Si ephemeral_letters est activé, on envoie en éphémère (autodestruction 6s) dans ce salon cible
              if (game.ephemeral_letters === 1 || game.ephemeral_letters === undefined || game.ephemeral_letters === null) {
                targetAnnounceChannel.send({ content: `<@${userId}> 🍑 *Ce message s'autodétruira dans 6 secondes...*`, embeds: [gameEmbed] }).then(msg => {
                  setTimeout(() => msg.delete().catch(() => {}), 6000);
                }).catch(console.error);
              } else {
                // Sinon, on envoie normalement sans autodestruction dans le salon cible
                targetAnnounceChannel.send({ content: `<@${userId}>`, embeds: [gameEmbed] }).catch(console.error);
              }
            }
          }
        }
      }
    }
  }
}
};
