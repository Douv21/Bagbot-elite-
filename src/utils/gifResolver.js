/**
 * GIF des actions :
 *  - transforme les liens de page (Tenor, Giphy, Imgur .gifv) en lien direct que Discord sait afficher dans un embed ;
 *  - fournit des GIF par défaut (nekos.best, sans clé) pour les actions tout public sans GIF configuré.
 * Aucune source automatique pour les actions +18 : celles-ci n'affichent que les GIF ajoutés dans le dashboard.
 */
const cache = new Map();

const NEKOS = {
  calin: 'hug', embrasser: 'kiss', patpat: 'pat', gifle: 'slap', chatouiller: 'tickle', mordre: 'bite',
  danser: 'dance', dormir: 'sleep', caresser: 'cuddle', reconforter: 'cuddle', flirter: 'wink', seduire: 'blowkiss',
  rose: 'blowkiss', reveiller: 'poke', cuisiner: 'feed', lit: 'lappillow', attrape: 'carry', batailleoreiller: 'bonk',
  vin: 'sip', oups: 'facepalm', reanimer: 'kiss',
  douche: 'blush', masser: 'cuddle', agenouiller: 'blush', laisse: 'smug', deshabiller: 'blush'
};

const isDirectImage = url => /\.(gif|png|jpe?g|webp)(\?|$)/i.test(url) || /^https:\/\/(media\d*|i)\.giphy\.com\//.test(url) || /^https:\/\/media\d*\.tenor\.com\//.test(url);

async function resolveGifUrl(url) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//.test(u)) return u;
  if (cache.has(u)) return cache.get(u);
  let out = u;
  try {
    const giphy = u.match(/^https?:\/\/(?:www\.)?giphy\.com\/(?:gifs|embed)\/(?:[\w-]*-)?([A-Za-z0-9]{6,})\/?(?:\?.*)?$/);
    const imgur = u.match(/^(https?:\/\/i\.imgur\.com\/\w+)\.gifv$/i);
    if (giphy) out = `https://media.giphy.com/media/${giphy[1]}/giphy.gif`;
    else if (imgur) out = `${imgur[1]}.gif`;
    else if (/^https?:\/\/(?:www\.)?tenor\.com\//.test(u) && !isDirectImage(u)) {
      const res = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Bagbot)' }, signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const html = await res.text();
        const m = html.match(/https:\/\/media\d*\.tenor\.com\/[^"'\s]+?\.gif/);
        if (m) out = m[0].replace(/\\u002F/g, '/');
      }
    }
  } catch (_) { /* on garde le lien d'origine */ }
  cache.set(u, out);
  return out;
}

/** GIF par défaut d'une action tout public, sous la même forme que la table action_gifs. */
async function fallbackGifs(actionName, interaction = null) {
  const endpoint = NEKOS[actionName];
  if (!endpoint) return [];
  // Priorité aux GIF sensuels/érotiques/NSFW (RedGifs) là où c'est autorisé (salon NSFW ou MP)
  if (interaction) {
    const nsfw = require('./nsfwGifs');
    if (nsfw.SEARCH[actionName] && nsfw.allowedHere(interaction, actionName)) return [];
  }
  try {
    const res = await fetch(`https://nekos.best/api/v2/${endpoint}?amount=5`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || []).filter(r => r.url).map(r => ({ gif_url: r.url }));
  } catch (_) {
    return [];
  }
}

/**
 * Ne garde que les GIF configurés qui peuvent vraiment s'afficher (fichier présent, lien d'image ou lien convertible).
 * Un GIF cassé ne bloque donc plus le GIF automatique.
 */
async function usableGifs(gifs) {
  const fs = require('fs');
  const path = require('path');
  const out = [];
  for (const g of gifs || []) {
    const u = String(g?.gif_url || '').trim();
    if (u.startsWith('/action-gifs/') || u.startsWith('/uploads/')) {
      const fname = path.basename(u);
      const pData = path.join(__dirname, '../../data/action_gifs', fname);
      const pPub = path.join(__dirname, '../../public/uploads', fname);
      if (fs.existsSync(pData) || fs.existsSync(pPub)) out.push(g);
    } else if (/^https?:\/\//.test(u) && isDirectImage(await resolveGifUrl(u))) {
      out.push(g);
    }
  }
  if (gifs?.length && out.length < gifs.length) console.log(`[GIF] ${gifs.length - out.length} GIF configuré(s) ignoré(s) : fichier absent ou lien qui n'est pas une image`);
  return out;
}

module.exports = { resolveGifUrl, fallbackGifs, usableGifs, isDirectImage, NEKOS };
