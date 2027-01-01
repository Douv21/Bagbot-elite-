/** Logs tirés du journal d'audit de Discord : l'auteur de l'action y est toujours indiqué. */
const { EmbedBuilder, AuditLogEvent: A, PermissionsBitField } = require('discord.js');

const GREEN = '#2ECC71', ORANGE = '#E67E22', RED = '#E74C3C', BLUE = '#3498DB';
const PERMS = { ViewChannel: 'Voir', SendMessages: 'Écrire', ReadMessageHistory: 'Lire l\'historique', ManageMessages: 'Gérer les messages', ManageChannels: 'Gérer les salons', ManageRoles: 'Gérer les rôles', Connect: 'Se connecter', Speak: 'Parler', AddReactions: 'Réagir', AttachFiles: 'Joindre des fichiers', EmbedLinks: 'Intégrer des liens', SendMessagesInThreads: 'Écrire dans les fils', CreatePublicThreads: 'Créer des fils', CreatePrivateThreads: 'Créer des fils privés', MentionEveryone: 'Mentionner @everyone', Administrator: 'Administrateur', BanMembers: 'Bannir', KickMembers: 'Expulser', ModerateMembers: 'Exclure temporairement', ManageGuild: 'Gérer le serveur', ManageNicknames: 'Gérer les pseudos', ManageThreads: 'Gérer les fils', ManageWebhooks: 'Gérer les webhooks', UseApplicationCommands: 'Commandes', UseExternalEmojis: 'Émojis externes', UseExternalStickers: 'Autocollants externes', MuteMembers: 'Rendre muet', DeafenMembers: 'Mettre en sourdine', MoveMembers: 'Déplacer en vocal' };
const names = bits => new PermissionsBitField(BigInt(bits)).toArray().map(n => PERMS[n] || n);
const list = (values, max = 15) => values.slice(0, max).join(', ') + (values.length > max ? ` et ${values.length - max} autre(s)` : '');

/** Droits ajoutés et retirés entre deux valeurs. */
function permissionDiff(before, after) {
  const b = BigInt(before ?? 0), a = BigInt(after ?? 0);
  return { added: names(a & ~b), removed: names(b & ~a) };
}

const KEYS = { name: 'Nom', topic: 'Sujet', description: 'Description', tags: 'Émoji lié', archived: 'Archivé', locked: 'Verrouillé', privacy_level: 'Visibilité', status: 'État', location: 'Lieu', scheduled_start_time: 'Début', scheduled_end_time: 'Fin', channel_id: 'Salon', enabled: 'Actif', rate_limit_per_user: 'Mode lent' };
const STATUS = { 1: 'Prévu', 2: 'En cours', 3: 'Terminé', 4: 'Annulé' };
function show(key, value) {
  if (value === undefined || value === null || value === '') return 'Aucun';
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
  if (key === 'channel_id') return `<#${value}>`;
  if (key === 'status') return STATUS[value] || String(value);
  if (/_time$/.test(key) && !Number.isNaN(Date.parse(value))) return `<t:${Math.floor(Date.parse(value) / 1000)}:f>`;
  return `\`${String(value).replace(/`/g, '\'').slice(0, 200)}\``;
}
const diffLines = entry => entry.changes.filter(c => KEYS[c.key]).map(c => `**${KEYS[c.key]} :** ${show(c.key, c.old)} ➡️ ${show(c.key, c.new)}`);
const nameOf = entry => entry.target?.name || entry.changes.find(c => c.key === 'name')?.new || entry.changes.find(c => c.key === 'name')?.old || entry.targetId || 'Inconnu';

const make = (category, label, icon) => (verb, color, isUpdate) => ({ category, build: entry => {
  const lines = isUpdate ? diffLines(entry) : [];
  if (isUpdate && !lines.length) return null;
  return { title: `${icon} ${label} ${verb}`, color, lines: [`**Nom :** \`${String(nameOf(entry)).slice(0, 100)}\``, ...lines] };
} });
function trio(category, label, icon, f = '') {
  const m = make(category, label, icon);
  return [m('Créé' + f, GREEN, false), m('Modifié' + f, ORANGE, true), m('Supprimé' + f, RED, false)];
}
const [emojiC, emojiU, emojiD] = trio('emojis', 'Émoji', '😀');
const [stickerC, stickerU, stickerD] = trio('emojis', 'Autocollant', '🏞️');
const [soundC, soundU, soundD] = trio('emojis', 'Son', '🎵');
const [eventC, eventU, eventD] = trio('events', 'Événement', '📅');
const [hookC, hookU, hookD] = trio('config', 'Webhook', '🪝');
const [integC, integU, integD] = trio('config', 'Intégration', '🔌', 'e');
const [ruleC, ruleU, ruleD] = trio('automod', 'Règle AutoMod', '🛡️', 'e');

const stage = (title, color) => ({ category: 'stages', build: e => ({ title, color, lines: [`**Sujet :** ${show('topic', e.target?.topic || e.changes.find(c => c.key === 'topic')?.new || e.changes.find(c => c.key === 'topic')?.old)}`, e.extra?.channel?.id || e.extra?.id ? `**Salon :** <#${e.extra.channel?.id || e.extra.id}>` : null] }) });
const overwrite = (title, color) => ({ category: 'structure', build: e => {
  const get = (key, side) => e.changes.find(c => c.key === key)?.[side];
  const allow = permissionDiff(get('allow', 'old'), get('allow', 'new')), deny = permissionDiff(get('deny', 'old'), get('deny', 'new'));
  const who = e.extra?.id ? (e.extra.user || String(e.extra.type) === '1' ? `<@${e.extra.id}>` : `<@&${e.extra.id}>`) : 'Inconnu';
  const lines = [allow.added.length && `✅ **Autorisé :** ${list(allow.added)}`, deny.added.length && `⛔ **Refusé :** ${list(deny.added)}`, (allow.removed.length || deny.removed.length) && `➖ **Remis au neutre :** ${list([...new Set([...allow.removed.filter(x => !deny.added.includes(x)), ...deny.removed.filter(x => !allow.added.includes(x))])]) || 'rien'}`].filter(l => l && !l.endsWith(': rien'));
  return { title, color, lines: [`**Salon :** <#${e.targetId}>`, `**Pour :** ${who}`, ...lines] };
} });
const invite = (title, color) => ({ category: 'invites', build: e => {
  const get = key => { const c = e.changes.find(x => x.key === key); return c?.new ?? c?.old; };
  const age = Number(get('max_age') ?? 0), uses = Number(get('max_uses') ?? 0);
  return { title, color, lines: [`**Lien :** \`${get('code') || e.target?.code || 'inconnu'}\``, get('channel_id') ? `**Salon :** <#${get('channel_id')}>` : null, `**Durée :** ${age ? `${Math.round(age / 3600)} h` : 'illimitée'} · **Utilisations :** ${uses || 'illimitées'}`] };
} });
const native = (title, extra) => ({ category: 'automod', noAuthor: true, build: e => ({ title, color: '#FF8C00', lines: [`**Membre :** <@${e.targetId || e.executorId}>`, `**Règle :** \`${e.extra?.autoModerationRuleName || 'inconnue'}\``, e.extra?.channel?.id ? `**Salon :** <#${e.extra.channel.id}>` : null, extra] }) });
const pin = (title, color) => ({ category: 'messagePin', channelId: e => e.extra?.channel?.id, build: e => ({ title, color, lines: [`**Auteur du message :** <@${e.targetId}>`, `**Salon :** <#${e.extra?.channel?.id}>`, e.extra?.messageId ? `**Lien :** [voir le message](https://discord.com/channels/${e.guildId}/${e.extra.channel?.id}/${e.extra.messageId})` : null] }) });

const HANDLERS = {
  [A.EmojiCreate]: emojiC, [A.EmojiUpdate]: emojiU, [A.EmojiDelete]: emojiD,
  [A.StickerCreate]: stickerC, [A.StickerUpdate]: stickerU, [A.StickerDelete]: stickerD,
  [A.SoundboardSoundCreate]: soundC, [A.SoundboardSoundUpdate]: soundU, [A.SoundboardSoundDelete]: soundD,
  [A.GuildScheduledEventCreate]: eventC, [A.GuildScheduledEventUpdate]: eventU, [A.GuildScheduledEventDelete]: eventD,
  [A.WebhookCreate]: hookC, [A.WebhookUpdate]: hookU, [A.WebhookDelete]: hookD,
  [A.IntegrationCreate]: integC, [A.IntegrationUpdate]: integU, [A.IntegrationDelete]: integD,
  [A.AutoModerationRuleCreate]: ruleC, [A.AutoModerationRuleUpdate]: ruleU, [A.AutoModerationRuleDelete]: ruleD,
  [A.AutoModerationBlockMessage]: native('🛡️ Message Bloqué par AutoMod', '**Action :** message bloqué'),
  [A.AutoModerationFlagToChannel]: native('🛡️ Message Signalé par AutoMod', '**Action :** message signalé'),
  [A.AutoModerationUserCommunicationDisabled]: native('🛡️ Membre Exclu par AutoMod', '**Action :** exclusion temporaire'),
  [A.StageInstanceCreate]: stage('🎤 Conférence Lancée', GREEN), [A.StageInstanceUpdate]: stage('🎤 Conférence Modifiée', ORANGE), [A.StageInstanceDelete]: stage('🎤 Conférence Terminée', RED),
  [A.ChannelOverwriteCreate]: overwrite('🔐 Accès Ajouté à un Salon', GREEN), [A.ChannelOverwriteUpdate]: overwrite('🔐 Accès Modifié dans un Salon', ORANGE), [A.ChannelOverwriteDelete]: overwrite('🔐 Accès Retiré d\'un Salon', RED),
  [A.InviteCreate]: invite('🔗 Invitation Créée', GREEN), [A.InviteDelete]: invite('🔗 Invitation Supprimée', RED),
  [A.MessagePin]: pin('📌 Message Épinglé', BLUE), [A.MessageUnpin]: pin('📌 Message Désépinglé', ORANGE),
  [A.ThreadUpdate]: { category: 'threads', channelId: e => e.target?.parentId, build: e => { const lines = diffLines(e); return lines.length ? { title: '🧵 Fil Modifié', color: ORANGE, lines: [`**Fil :** <#${e.targetId}>`, ...lines] } : null; } },
  [A.BotAdd]: { category: 'config', build: e => ({ title: '🤖 Bot Ajouté au Serveur', color: ORANGE, lines: [`**Bot :** <@${e.targetId}>`] }) },
  [A.MemberMove]: { category: 'voice', build: e => ({ title: '↪️ Membre(s) Déplacé(s) en Vocal', color: BLUE, lines: [`**Nombre :** ${e.extra?.count || 1}`, e.extra?.channel?.id ? `**Vers :** <#${e.extra.channel.id}>` : null] }) },
  [A.MemberDisconnect]: { category: 'voice', build: e => ({ title: '⏏️ Membre(s) Déconnecté(s) du Vocal', color: RED, lines: [`**Nombre :** ${e.extra?.count || 1}`] }) },
  [A.MemberUpdate]: { category: 'voice', build: e => {
    const lines = e.changes.filter(c => ['mute', 'deaf'].includes(c.key)).map(c => `**${c.key === 'mute' ? 'Micro coupé' : 'Casque coupé'} :** ${c.new ? 'Oui' : 'Non'}`);
    return lines.length ? { title: '🔇 Sourdine Vocale', color: ORANGE, lines: [`**Membre :** <@${e.targetId}>`, ...lines] } : null;
  } },
  [A.MemberPrune]: { category: 'moderation', build: e => ({ title: '🧹 Purge de Membres Inactifs', color: RED, lines: [`**Expulsés :** ${e.extra?.removed ?? '?'}`, `**Inactifs depuis :** ${e.extra?.days ?? '?'} jour(s)`] }) },
  [A.ApplicationCommandPermissionUpdate]: { category: 'config', build: () => ({ title: '⚙️ Droits d\'une Commande Modifiés', color: ORANGE, lines: [] }) }
};

/** { category, embed, channelId } à envoyer, ou null si l'entrée n'est pas à noter. */
function describeEntry(entry, guild, botId) {
  const handler = HANDLERS[entry.action];
  if (!handler) return null;
  // Le bot rouvre lui-même les fils et gère ses propres webhooks : sans intérêt dans les logs
  if (entry.executorId === botId && [A.ThreadUpdate, A.WebhookCreate, A.WebhookUpdate, A.WebhookDelete].includes(entry.action)) return null;
  const made = handler.build(Object.assign(Object.create(entry), { guildId: guild.id, changes: entry.changes || [] }));
  if (!made) return null;
  const lines = made.lines.filter(Boolean);
  if (!handler.noAuthor) lines.push(`**Par :** ${entry.executorId ? `<@${entry.executorId}>` : 'Inconnu'}`);
  if (entry.reason) lines.push(`**Raison :** ${String(entry.reason).slice(0, 300)}`);
  return { category: handler.category, channelId: handler.channelId?.(entry) || ([A.ChannelOverwriteCreate, A.ChannelOverwriteUpdate, A.ChannelOverwriteDelete].includes(entry.action) ? entry.targetId : undefined), embed: new EmbedBuilder().setTitle(made.title).setDescription(lines.join('\n').slice(0, 4000)).setColor(made.color).setTimestamp() };
}

module.exports = { describeEntry, permissionDiff, list };
