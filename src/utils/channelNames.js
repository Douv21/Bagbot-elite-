/**
 * Outils pour les noms de salons : lettres illisibles, style d'écriture, mise en forme.
 *
 * Les lettres « stylisées » (𝑨𝒃𝒄) viennent d'un alphabet mathématique sans lettres accentuées :
 * les générateurs de texte remplacent alors é, è, à… par des caractères qui ne s'affichent nulle part.
 */
const { ChannelType } = require('discord.js');

const EMOJI = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3)(?:\uFE0F|\p{Emoji_Modifier}|\u200D(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})\uFE0F?)*/u;
const UNREADABLE = /[\p{Cn}\p{Co}\p{Cs}\uFFFD]/gu;
const FANCY = /[\u{1D400}-\u{1D7FF}]/u;
const CORE = /(?:[\p{L}\p{N}\p{Cn}\p{Co}\uFFFD'’+&]|[\s\-_](?=[\p{L}\p{N}\p{Cn}]))+/u;
const TEXT_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum, ChannelType.GuildMedia];

const hasUnreadable = name => new RegExp(UNREADABLE.source, 'u').test(String(name));
const emojiOf = name => (String(name).match(EMOJI) || [''])[0];

/** Mots d'un nom, sans émoji ni décoration ; les lettres illisibles deviennent « ? ». */
function wordsOf(name) {
  return String(name)
    .replace(new RegExp(EMOJI.source, 'gu'), ' ')
    .normalize('NFKC')
    .replace(UNREADABLE, '?')
    .replace(/[^\p{L}\p{N}'’?+&\s-]/gu, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Lettres grasses italiques (𝑨 = U+1D468, 𝒂 = U+1D482) ; les accents restent en lettres normales, lisibles.
const toFancy = text => [...text].map(c => {
  if (c >= 'A' && c <= 'Z') return String.fromCodePoint(0x1D468 + c.charCodeAt(0) - 65);
  if (c >= 'a' && c <= 'z') return String.fromCodePoint(0x1D482 + c.charCodeAt(0) - 97);
  return c;
}).join('');

const capitalize = text => text.charAt(0).toLocaleUpperCase('fr-FR') + text.slice(1);

/** Ce que Discord fera du nom : minuscules et tirets pour les salons écrits. */
function discordName(name, type) {
  let result = String(name).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (TEXT_TYPES.includes(type)) result = result.toLocaleLowerCase('fr-FR').replace(/\s+/g, '-').replace(/^#+/, '');
  return result.slice(0, 100);
}

/** Met un nom en forme : {e} émoji, {N} Nom, {n} nom, {NOM} NOM. */
function formatName(template, { emoji, words, fancy }, type) {
  if (!words) return null;
  const shape = text => (fancy ? toFancy(text) : text);
  const pattern = emoji ? template : '{N}';
  const name = pattern
    .replace('{e}', emoji)
    .replace('{NOM}', shape(words.toLocaleUpperCase('fr-FR')))
    .replace('{N}', shape(capitalize(words)))
    .replace('{n}', shape(words.toLocaleLowerCase('fr-FR')));
  return discordName(name, type);
}

/** Retrouve le modèle d'écriture le plus utilisé sur le serveur, par exemple « 『{e}』・{N} ». */
function detectTemplate(names, fallback, { upper = false, needsEmoji = true } = {}) {
  const counts = new Map();
  for (const name of names) {
    let template = String(name).normalize('NFC');
    const emoji = emojiOf(template);
    if (emoji) template = template.replace(emoji, '\u0001');
    const core = (template.match(CORE) || [''])[0].replace(/^[\s\-_]+|[\s\-_]+$/g, '');
    if (!/[\p{L}\p{Cn}]/u.test(core)) continue;
    template = template.replace(core, upper ? '{NOM}' : '{N}').replace('\u0001', '{e}').trim();
    if (needsEmoji && !emoji) continue;
    counts.set(template, (counts.get(template) || 0) + 1);
  }
  const [best] = [...counts].sort((a, b) => b[1] - a[1])[0] || [fallback];
  return best;
}

const isFancy = names => names.length > 0 && names.filter(n => FANCY.test(n)).length / names.length > 0.3;

module.exports = { EMOJI, TEXT_TYPES, hasUnreadable, emojiOf, wordsOf, formatName, discordName, detectTemplate, isFancy, toFancy };
