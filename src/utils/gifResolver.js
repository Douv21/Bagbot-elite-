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
  // Lien Tenor « /m/ » (lien de partage) : Discord y voit une page web, pas une image → lien direct du fichier
  out = out.replace(/^https?:\/\/media\d*\.tenor\.com\/m\//i, 'https://media.tenor.com/');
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
const DISCORD_CDN = /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\/(attachments|ephemeral-attachments)\//i;

/** Lien de fichier Discord : signé, il expire au bout de ~24 h (paramètre ex= en hexadécimal). */
function discordLinkExpired(url) {
  const m = String(url).match(/[?&]ex=([0-9a-f]+)/i);
  return m ? parseInt(m[1], 16) * 1000 < Date.now() : false;
}

/**
 * Copie un GIF hébergé sur Discord dans public/uploads (lien permanent) et met à jour la base.
 * Un lien expiré est d'abord renouvelé par l'API Discord (attachments/refresh-urls).
 */
async function persistDiscordGif(g, client) {
  const fs = require('fs');
  const path = require('path');
  let url = String(g.gif_url || '').trim();
  try {
    if (client?.rest) {
      const res = await client.rest.post('/attachments/refresh-urls', { body: { attachment_urls: [url] } }).catch(() => null);
      const fresh = res?.refreshed_urls?.[0]?.refreshed;
      if (fresh) url = fresh;
    }
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (!buf.length || buf.length > 25 * 1024 * 1024) return null;
    const ext = (url.split('?')[0].match(/\.(gif|png|jpe?g|webp)$/i) || [, 'gif'])[1].toLowerCase();
    const dir = path.join(__dirname, '../../public/uploads');
    fs.mkdirSync(dir, { recursive: true });
    const name = `${Date.now()}-${Math.round(Math.random() * 1e9)}.${ext}`;
    fs.writeFileSync(path.join(dir, name), buf);
    const local = `/uploads/${name}`;
    if (g.id) require('../database/db').db.prepare('UPDATE action_gifs SET gif_url = ? WHERE id = ?').run(local, g.id);
    console.log(`[GIF] Lien Discord copié sur le serveur : ${local}`);
    return local;
  } catch (err) {
    console.warn('[GIF] Copie du lien Discord impossible :', err.message);
    return null;
  }
}

async function usableGifs(gifs, client = null) {
  const fs = require('fs');
  const path = require('path');
  const out = [];
  // Ordre aléatoire et arrêt au premier GIF valide : rapide même avec beaucoup de GIF
  const pool = [...(gifs || [])].sort(() => Math.random() - 0.5);
  for (const g of pool) {
    if (out.length) break;
    let u = String(g?.gif_url || '').trim();
    // Lien de fichier Discord : on le rapatrie sur le serveur pour qu'il ne s'efface plus
    if (DISCORD_CDN.test(u)) {
      const local = await persistDiscordGif(g, client);
      if (local) { g.gif_url = local; u = local; }
      else if (discordLinkExpired(u)) continue;
    }
    if (u.startsWith('/action-gifs/') || u.startsWith('/uploads/')) {
      const fname = path.basename(u);
      const pData = path.join(__dirname, '../../data/action_gifs', fname);
      const pPub = path.join(__dirname, '../../public/uploads', fname);
      if (fs.existsSync(pData) || fs.existsSync(pPub)) out.push(g);
    } else if (/^https?:\/\//.test(u) && isDirectImage(await resolveGifUrl(u))) {
      out.push(g);
    }
  }
  if (gifs?.length && !out.length) console.log(`[GIF] Aucun des ${gifs.length} GIF configurés n'est affichable`);
  return out;
}

/** Image à mettre dans l'embed pour un fichier local : en pièce jointe, ou par lien public s'il dépasse la limite de Discord (10 Mo). */
async function localGifEmbed(relUrl, files, targetFiles, AttachmentBuilder) {
  const fs = require('fs');
  const path = require('path');
  const absPath = path.join(__dirname, '../../public', relUrl);
  if (!fs.existsSync(absPath)) return null;
  if (fs.statSync(absPath).size > 9.5 * 1024 * 1024) {
    const base = await require('./helpers').getActivePublicUrl().catch(() => null);
    return base ? `${String(base).replace(/\/$/, '')}${relUrl}` : null;
  }
  const filename = path.basename(relUrl);
  files.push(new AttachmentBuilder(absPath, { name: filename }));
  if (targetFiles) targetFiles.push(new AttachmentBuilder(absPath, { name: filename }));
  return `attachment://${filename}`;
}

module.exports = { resolveGifUrl, fallbackGifs, usableGifs, persistDiscordGif, discordLinkExpired, localGifEmbed, isDirectImage, DISCORD_CDN, NEKOS };
