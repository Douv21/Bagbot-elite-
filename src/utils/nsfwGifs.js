/**
 * Clips par défaut des actions +18, quand aucun GIF n'est configuré dans le dashboard.
 * Source : RedGifs (contenu adulte réel, créateurs vérifiés), via son jeton temporaire public.
 * RedGifs fournit des vidéos courtes (MP4) : le clip est joint au message, Discord le lit en boucle.
 *
 * Garde-fous :
 *  - seulement dans un salon NSFW, ou en MP (où le bot exige déjà que les deux membres soient vérifiés +18) ;
 *  - créateurs vérifiés uniquement quand l'information est fournie ;
 *  - exclusion des tags évoquant des mineurs, du dessin (hentai, 3D…) ou l'absence de consentement.
 * Désactivable dans .env : NSFW_DEFAULT_GIFS=off
 */
const { AttachmentBuilder } = require('discord.js');
const { getMemberGender } = require('./genderHelper');

// Recherche par action ; { m, f } = selon le genre de la cible
const SEARCH = {
  branler: { m: 'handjob', f: 'fingering' },
  sucer: { m: 'blowjob', f: 'pussy licking' },
  doigter: { m: 'prostate massage', f: 'fingering' },
  lecher: { m: 'ball licking', f: 'pussy licking' },
  fuck: 'sex',
  sodo: 'anal',
  '69': '69',
  biffle: 'cock slap',
  mouiller: { m: 'hard cock', f: 'wet pussy' },
  orgasme: { m: 'cumshot', f: 'female orgasm' },
  touche: 'groping',
  spank: 'spanking',
  deshabiller: 'striptease',
  orgie: 'orgy',
  tirercheveux: 'hair pulling',
  collier: 'collar',
  punir: 'bdsm',
  ordonner: 'femdom',
  tromper: 'cheating'
};

const BLOCKED = /\b(teen|teens|young|younger|petite|tiny|small|schoolgirl|school|student|uniform|barely|18yo|19yo|babysitter|step\w*|daughter|son|sister|brother|mom|dad|family|innocent|virgin|first time|hentai|anime|cartoon|animated|animation|3d|sfm|blender|drawn|drawing|rule ?34|cgi|ai|loli|shota|rape|forced|force|drunk|sleeping|sleep|passed out|unconscious|hidden|spy|voyeur|leaked|leak|revenge|non ?consent|cnc)\b/i;

let token = null;
let tokenUntil = 0;

async function getToken() {
  if (token && Date.now() < tokenUntil) return token;
  const res = await fetch('https://api.redgifs.com/v2/auth/temporary', { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`RedGifs jeton HTTP ${res.status}`);
  token = (await res.json()).token;
  tokenUntil = Date.now() + 20 * 60 * 60 * 1000;
  return token;
}

const searchCache = new Map(); // requête → { at, gifs }

async function search(text) {
  const hit = searchCache.get(text);
  if (hit && Date.now() - hit.at < 6 * 60 * 60 * 1000) return hit.gifs;
  const t = await getToken();
  const url = `https://api.redgifs.com/v2/gifs/search?search_text=${encodeURIComponent(text)}&order=trending&count=80`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(5000) });
  if (res.status === 401) { token = null; throw new Error('RedGifs jeton expiré'); }
  if (!res.ok) throw new Error(`RedGifs recherche HTTP ${res.status}`);
  const data = await res.json();
  const all = data.gifs || [];
  const safe = all.filter(g => {
    const words = [...(g.tags || []), g.description || '', g.title || ''].join(' ');
    if (BLOCKED.test(words)) return false;
    if (g.duration && g.duration > 40) return false;
    return Boolean(g.urls?.sd || g.urls?.hd);
  });
  // Créateurs vérifiés en priorité ; sinon les autres clips qui passent les filtres
  const verified = safe.filter(g => g.verified === true);
  const gifs = verified.length >= 5 ? verified : safe;
  console.log(`[GIF +18] « ${text} » : ${all.length} résultats, ${safe.length} retenus (${verified.length} vérifiés)`);
  if (gifs.length) searchCache.set(text, { at: Date.now(), gifs });
  return gifs;
}

function allowedHere(interaction) {
  if (String(process.env.NSFW_DEFAULT_GIFS || '').toLowerCase() === 'off') return false;
  if (interaction.guild) return Boolean(interaction.channel?.nsfw);
  return true; // MP : vérification +18 des deux membres déjà faite avant la commande
}

/**
 * Renvoie une pièce jointe vidéo pour l'action, ou null.
 */
async function fetchNsfwClip(actionName, interaction, targetMember) {
  try {
    const entry = SEARCH[actionName];
    if (!entry) return null;
    if (!allowedHere(interaction)) { console.log(`[GIF +18] /${actionName} : salon non NSFW, pas de clip`); return null; }
    const text = typeof entry === 'string' ? entry : entry[getMemberGender(targetMember).gender === 'femme' ? 'f' : 'm'];
    const gifs = await search(text);
    for (let i = 0; i < 3 && gifs.length; i++) {
      const g = gifs[Math.floor(Math.random() * gifs.length)];
      const res = await fetch(g.urls.sd || g.urls.hd, { signal: AbortSignal.timeout(7000) });
      if (!res.ok) { console.warn(`[GIF +18] Téléchargement HTTP ${res.status}`); continue; }
      const size = Number(res.headers.get('content-length') || 0);
      if (size > 8 * 1024 * 1024) { console.warn('[GIF +18] Clip trop lourd, suivant'); continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 8 * 1024 * 1024) continue;
      console.log(`[GIF +18] Clip joint pour /${actionName} (${Math.round(buf.length / 1024)} Ko)`);
      return new AttachmentBuilder(buf, { name: `${actionName}.mp4` });
    }
  } catch (err) {
    console.warn('[GIF +18]', err.message);
  }
  return null;
}

module.exports = { fetchNsfwClip, search, SEARCH, BLOCKED };
