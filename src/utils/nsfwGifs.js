/**
 * Clips par défaut des actions +18, quand aucun GIF n'est configuré dans le dashboard.
 * Source : RedGifs (contenu adulte réel, créateurs vérifiés), via son jeton temporaire public.
 * RedGifs fournit des vidéos (MP4) : le bot en tire une boucle GIF de 4 s avec ffmpeg, affichée dans l'embed
 * comme les autres GIF. Jamais de vidéo : sans conversion réussie, pas de GIF. Seuls les clips étiquetés avec l'acte sont pris.
 *
 * Garde-fous :
 *  - seulement dans un salon NSFW, ou en MP (où le bot exige déjà que les deux membres soient vérifiés +18) ;
 *  - créateurs vérifiés uniquement quand l'information est fournie ;
 *  - exclusion des tags évoquant des mineurs, du dessin (hentai, 3D…) ou l'absence de consentement.
 * Désactivable dans .env : NSFW_DEFAULT_GIFS=off
 */
const { AttachmentBuilder } = require('discord.js');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawnSync } = require('child_process');

// Conversion MP4 → GIF animé avec ffmpeg (installé sur le serveur : sudo apt install ffmpeg)
let ffmpegOk = null;
function hasFfmpeg() {
  if (ffmpegOk === null) ffmpegOk = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
  return ffmpegOk;
}
const GIF_DIR = path.join(__dirname, '../../data/gif-cache');

function runFfmpeg(args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile('ffmpeg', args, { timeout: timeoutMs, maxBuffer: 1024 * 1024 }, err => (err ? reject(err) : resolve()));
  });
}

/** Courte boucle GIF (4 s, 320 px, 12 i/s) ; une fois faite, elle est gardée en cache sur le disque. */
async function toGif(id, mp4, duration) {
  if (!hasFfmpeg()) return null;
  const out = path.join(GIF_DIR, `${id}.gif`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  if (fs.existsSync(out)) return fs.readFileSync(out);
  const input = path.join(os.tmpdir(), `bagbot-${path.basename(id)}-${Date.now()}.mp4`);
  fs.writeFileSync(input, mp4);
  try {
    const start = duration && duration > 8 ? String(Math.min(3, Math.floor(duration / 4))) : '0';
    for (const [width, fps] of [[300, 10], [240, 9]]) {
      await runFfmpeg(['-y', '-ss', start, '-t', '3.5', '-i', input,
        '-vf', `fps=${fps},scale=${width}:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=80[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`,
        '-loop', '0', '-an', out], 30000);
      if (fs.statSync(out).size <= 7 * 1024 * 1024) return fs.readFileSync(out);
    }
    fs.rmSync(out, { force: true });
  } catch (err) {
    console.warn('[GIF +18] Conversion GIF impossible :', err.message);
    fs.rmSync(out, { force: true });
  } finally {
    fs.rmSync(input, { force: true });
  }
  return null;
}
const { getMemberGender } = require('./genderHelper');

// Recherche par action (actions +18 uniquement ; les actions normales utilisent nekos.best via gifResolver.js)
const SEARCH = {
  branler: ['handjob', 'titfuck', 'titty fuck'],
  sucer: ['blowjob', 'deepthroat'],
  doigter: 'fingering',
  lecher: ['pussy licking', 'eating pussy', 'cunnilingus'],
  fuck: 'sex',
  sodo: 'anal',
  '69': '69',
  biffle: ['cock slap', 'cock slapping', 'dick slap'],
  mouiller: { m: ['hard cock', 'big dick'], f: ['wet pussy', 'squirting'] },
  orgasme: { m: 'cumshot', f: 'female orgasm' },
  touche: ['groping', 'boob grab', 'ass grab'],
  spank: 'spanking',
  deshabiller: 'striptease',
  orgie: 'orgy',
  tirercheveux: 'hair pulling',
  collier: 'collar',
  punir: 'bdsm',
  ordonner: 'femdom',
  tromper: 'cheating',
  agenouiller: ['submissive', 'blowjob', 'on knees'],
  douche: ['shower sex', 'shower'],
  lit: ['passionate', 'lingerie', 'bed'],
  masser: 'erotic massage',
  laisse: 'leash'
};
// Tags RedGifs exigés : le clip doit porter l'un d'eux, sinon il ne montre pas l'acte demandé
const REQUIRED = {
  'handjob': ['handjob', 'hand job', 'jerking', 'jerking off', 'stroking', 'handjob pov'],
  'jerking off': ['handjob', 'hand job', 'jerking', 'jerking off', 'jerk off', 'stroking'],
  'titfuck': ['titfuck', 'titty fuck', 'titjob', 'boobjob', 'paizuri'],
  'titty fuck': ['titty fuck', 'titfuck', 'titjob', 'boobjob'],
  'fingering': ['fingering'],
  'blowjob': ['blowjob', 'blow job', 'deepthroat', 'sucking'],
  'pussy licking': ['pussy licking', 'pussy eating', 'eating pussy', 'cunnilingus'],
  'prostate massage': ['prostate', 'prostate massage'],
  'ball licking': ['ball licking', 'ball sucking', 'balls'],
  'sex': ['sex', 'fucking', 'missionary', 'doggystyle', 'doggy', 'riding', 'cowgirl'],
  'anal': ['anal'],
  '69': ['69', 'sixty nine'],
  'cock slap': ['cock slap', 'cock slapping', 'dick slap', 'dick slapping', 'face slap'],
  'cock slapping': ['cock slap', 'cock slapping', 'dick slap', 'dick slapping'],
  'dick slap': ['cock slap', 'cock slapping', 'dick slap', 'dick slapping'],
  'hard cock': ['hard cock', 'erection', 'boner'],
  'wet pussy': ['wet pussy', 'wet', 'squirt', 'dripping'],
  'cumshot': ['cumshot', 'cum', 'cumming'],
  'female orgasm': ['orgasm', 'female orgasm', 'squirt'],
  'groping': ['groping', 'boob grab', 'ass grab'],
  'spanking': ['spanking', 'spank'],
  'striptease': ['striptease', 'strip', 'undressing'],
  'orgy': ['orgy', 'group sex', 'gangbang'],
  'hair pulling': ['hair pulling', 'hair pull'],
  'collar': ['collar', 'leash'],
  'bdsm': ['bdsm', 'bondage'],
  'femdom': ['femdom'],
  'submissive': ['submissive', 'bdsm', 'blowjob', 'kneeling'],
  'cheating': ['cheating', 'cuckold', 'hotwife'],
  'deepthroat': ['deepthroat', 'blowjob'],
  'eating pussy': ['pussy licking', 'pussy eating', 'eating pussy', 'cunnilingus'],
  'cunnilingus': ['pussy licking', 'pussy eating', 'eating pussy', 'cunnilingus'],
  'ball sucking': ['ball sucking', 'ball licking', 'balls'],
  'big dick': ['big dick', 'big cock', 'hard cock', 'erection'],
  'squirting': ['squirting', 'squirt', 'wet pussy'],
  'prostate': ['prostate', 'prostate massage', 'pegging'],
  'boob grab': ['boob grab', 'groping', 'grabbing boobs'],
  'ass grab': ['ass grab', 'groping', 'grabbing ass'],
  'kneeling': ['kneeling', 'on knees', 'knees'],
  'on knees': ['on knees', 'kneeling', 'knees'],
  'shower sex': ['shower', 'shower sex'],
  'shower': ['shower', 'shower sex'],
  'passionate': ['passionate', 'sensual', 'romantic', 'kissing'],
  'lingerie': ['lingerie', 'lace', 'bra', 'panties', 'sexy'],
  'bed': ['bed', 'bedroom', 'lingerie', 'passionate'],
  'erotic massage': ['massage', 'erotic massage', 'oil'],
  'leash': ['leash', 'collar'],
  'kissing': ['kissing', 'kiss', 'making out', 'french kiss'],
  'making out': ['making out', 'kissing', 'kiss'],
  'cuddling': ['cuddling', 'cuddle', 'spooning'],
  'sensual': ['sensual', 'romantic', 'passionate', 'intimate'],
  'caressing': ['caressing', 'caress', 'touching', 'sensual'],
  'teasing': ['teasing', 'tease', 'seductive', 'flirting'],
  'biting': ['biting', 'bite', 'lip biting'],
  'neck kissing': ['neck kissing', 'neck kiss', 'kissing'],
  'kitchen sex': ['kitchen', 'cooking', 'counter'],
  'apron': ['apron', 'kitchen', 'cooking'],
  'lap dance': ['lap dance', 'lapdance', 'dancing', 'dance'],
  'strip dance': ['strip', 'striptease', 'dance', 'dancing'],
  'twerk': ['twerk', 'twerking', 'dance'],
  'spooning': ['spooning', 'cuddling', 'bed'],
  'bed': ['bed', 'bedroom', 'lingerie', 'passionate'],
  'lingerie': ['lingerie', 'lace', 'bra', 'panties', 'sexy'],
  'passionate': ['passionate', 'sensual', 'romantic', 'kissing'],
  'tickling': ['tickling', 'tickle', 'teasing'],
  'morning sex': ['morning', 'bed', 'passionate'],
  'against the wall': ['wall', 'standing', 'passionate'],
  'romantic': ['romantic', 'sensual', 'passionate', 'kissing']
};
const tagName = t => String(typeof t === 'object' && t ? (t.name || t.tag || '') : t).toLowerCase().trim();
const hasTag = (g, wanted) => (g.tags || []).some(t => { const n = tagName(t); return wanted.some(w => n === w || n.includes(w)); });

const BLOCKED = /\b(teen|teens|young|younger|schoolgirl|school|student|uniform|barely|18yo|19yo|babysitter|step\w*|daughter|son|sister|brother|mom|dad|family|innocent|virgin|first time|hentai|anime|cartoon|animated|animation|3d|sfm|blender|drawn|drawing|rule ?34|cgi|ai|loli|shota|rape|forced|force|drunk|sleeping|sleep|passed out|unconscious|hidden|spy|voyeur|leaked|leak|revenge|non ?consent|cnc|golden ?shower|pee|piss|urine|scat)\b/i;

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

// GIF refusés par un admin (/gifnon) : jamais réutilisés
const BAN_FILE = path.join(__dirname, '../../data/gif-ban.json');
let banned = new Set();
try { banned = new Set(JSON.parse(fs.readFileSync(BAN_FILE, 'utf8'))); } catch (_) { /* aucun */ }
const lastServed = new Map(); // action → { id, file }
const refilling = new Set(); // actions en cours d'enrichissement

function banLast(actionName) {
  const last = lastServed.get(actionName);
  if (!last) return null;
  banned.add(last.id);
  fs.mkdirSync(path.dirname(BAN_FILE), { recursive: true });
  fs.writeFileSync(BAN_FILE, JSON.stringify([...banned]));
  if (last.file) fs.rmSync(last.file, { force: true });
  for (const entry of searchCache.values()) entry.gifs = entry.gifs.filter(g => g.id !== last.id);
  lastServed.delete(actionName);
  return last.id;
}

/**
 * Pertinence : un clip qui porte l'étiquette voulue parmi ses premières et qui a peu d'étiquettes
 * montre surtout cet acte ; un clip à 15 étiquettes en montre de tout.
 */
function relevance(g, wanted) {
  const tags = (g.tags || []).map(t => String(typeof t === 'object' && t ? (t.name || t.tag || '') : t).toLowerCase());
  const idx = tags.findIndex(t => wanted.some(w => t === w || t.includes(w)));
  const hits = tags.filter(t => wanted.some(w => t === w || t.includes(w))).length;
  return (idx < 0 ? 20 : idx) + tags.length * 0.5 - hits * 2;
}

const titleCase = text => text.replace(/\b\w/g, c => c.toUpperCase());
const tagCache = new Map();

/**
 * Nom exact du tag RedGifs pour une recherche (« ball licking » → « Ball Licking »), via les suggestions de RedGifs.
 * La recherche RedGifs se fait par tag (paramètre tags=) : un texte libre est ignoré et renvoie les clips du moment.
 */
async function resolveTag(text, t) {
  if (tagCache.has(text)) return tagCache.get(text);
  let tag = titleCase(text);
  try {
    const res = await fetch(`https://api.redgifs.com/v2/search/suggest?query=${encodeURIComponent(text)}`, { headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.items || data.tags || data.suggestions || []);
      const names = list.map(x => (typeof x === 'string' ? x : (x.text || x.name || x.tag || ''))).filter(Boolean);
      const exact = names.find(n => n.toLowerCase() === text.toLowerCase());
      const close = names.find(n => n.toLowerCase().includes(text.toLowerCase()));
      if (exact || close) tag = exact || close;
    }
  } catch (_) { /* nom par défaut */ }
  tagCache.set(text, tag);
  return tag;
}

async function search(text) {
  const hit = searchCache.get(text);
  if (hit && Date.now() - hit.at < 6 * 60 * 60 * 1000) return hit.gifs;
  const t = await getToken();
  const tag = await resolveTag(text, t);
  const url = `https://api.redgifs.com/v2/gifs/search?type=g&order=top&count=80&page=1&tags=${encodeURIComponent(tag)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(6000) });
  if (res.status === 401) { token = null; throw new Error('RedGifs jeton expiré'); }
  if (!res.ok) throw new Error(`RedGifs recherche HTTP ${res.status}`);
  const data = await res.json();
  const all = data.gifs || [];
  const wanted = REQUIRED[text];
  const EXCLUDE_SEX = ['sex', 'fucking', 'doggystyle', 'doggy', 'missionary', 'cowgirl', 'reverse cowgirl', 'riding', 'anal', 'creampie', 'threesome', 'gangbang', 'orgy', 'blowjob', 'deepthroat', 'pussy licking'];
  const EXCLUDE_FOR = {
    'handjob': EXCLUDE_SEX,
    'jerking off': EXCLUDE_SEX,
    'titfuck': EXCLUDE_SEX,
    'titty fuck': EXCLUDE_SEX,
    'fingering': ['sex', 'fucking', 'doggystyle', 'missionary', 'cowgirl', 'riding', 'anal', 'creampie', 'blowjob']
  };
  const excluded = EXCLUDE_FOR[text];
  const why = { tag: 0, bloque: 0, url: 0 };
  const safe = all.filter(g => {
    // La durée n'est plus un critère : seules 4 s sont gardées, et la taille du téléchargement est limitée
    if (!(g.urls?.sd || g.urls?.hd)) { why.url++; return false; }
    if (wanted && !hasTag(g, wanted)) { why.tag++; return false; }
    if (excluded && hasTag(g, excluded)) { why.bloque++; return false; }
    const words = [...(g.tags || []).map(tagName), g.description || '', g.title || ''].join(' ');
    if (BLOCKED.test(words)) { why.bloque++; return false; }
    return true;
  });
  if (!safe.length && all.length) {
    const sample = all[0] || {};
    console.log(`[GIF +18] « ${text} » écartés : ${why.tag} sans le bon tag, ${why.bloque} tags interdits, ${why.url} sans vidéo · exemple de tags : ${JSON.stringify(sample.tags || null).slice(0, 120)}`);
  }
  // Créateurs vérifiés en priorité ; sinon les autres clips qui passent les filtres
  const ranked = safe.filter(g => !banned.has(g.id)).sort((a, b) => relevance(a, wanted || [text]) - relevance(b, wanted || [text]));
  // On ne garde que le tiers le plus centré sur l'acte (au moins 5 clips)
  const focused = ranked.slice(0, Math.max(5, Math.ceil(ranked.length / 3)));
  const verified = focused.filter(g => g.verified === true);
  const gifs = verified.length >= 5 ? verified : focused;
  console.log(`[GIF +18] « ${text} » (tag ${tag}) : ${all.length} résultats, ${safe.length} retenus (${verified.length} vérifiés)`);
  if (gifs.length) searchCache.set(text, { at: Date.now(), gifs });
  return gifs;
}

function allowedHere(interaction, actionName) {
  if (String(process.env.NSFW_DEFAULT_GIFS || '').toLowerCase() === 'off') return false;
  if (interaction.guild) return Boolean((interaction.channel?.nsfw || interaction.channel?.parent?.nsfw));
  // En MP : autoriser tous les GIF NSFW, sensuels et érotiques disponibles dans SEARCH
  return Boolean(SEARCH[actionName]);
}

/**
 * Renvoie une pièce jointe vidéo pour l'action, ou null.
 */
const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** GIF déjà convertis pour cette recherche (dossier data/gif-cache/<recherche>/). */
function cachedGifs(text) {
  const dir = path.join(GIF_DIR, slug(text));
  try { return fs.readdirSync(dir).filter(f => f.endsWith('.gif') && !banned.has(f.slice(0, -4))).map(f => path.join(dir, f)); } catch { return []; }
}

/**
 * Renvoie une pièce jointe (GIF animé, sinon vidéo) pour l'action, ou null.
 */
async function fetchNsfwClip(actionName, interaction, targetMember) {
  try {
    const entry = SEARCH[actionName];
    if (!entry) return null;
    if (!allowedHere(interaction, actionName)) { console.log(`[GIF +18] /${actionName} : salon non NSFW, pas de clip`); return null; }
    const pickGender = typeof entry === 'object' && !Array.isArray(entry);
    const raw = pickGender ? entry[getMemberGender(targetMember).gender === 'femme' ? 'f' : 'm'] : entry;
    const queries = Array.isArray(raw) ? raw : [raw];
    const attach = (buf, ext) => new AttachmentBuilder(buf, { name: `${actionName}.${ext}` });

    const fetchOneClip = async (background = false) => {
      for (const text of [...queries].sort(() => Math.random() - 0.5)) {
        let gifs = [];
        try { gifs = await search(text); } catch (err) { console.warn('[GIF +18]', err.message); }
        const pool = [...gifs].sort(() => Math.random() - 0.5);
        for (const g of pool.slice(0, 3)) {
          const res = await fetch(g.urls.sd || g.urls.hd, { signal: AbortSignal.timeout(9000) }).catch(err => { console.warn('[GIF +18] Téléchargement :', err.message); return null; });
          if (!res || !res.ok) { if (res) console.warn(`[GIF +18] Téléchargement HTTP ${res.status}`); continue; }
          if (Number(res.headers.get('content-length') || 0) > 15 * 1024 * 1024) { console.warn('[GIF +18] Vidéo trop lourde, suivante'); continue; }
          const buf = Buffer.from(await res.arrayBuffer());
          const gif = await toGif(path.join(slug(text), g.id), buf, g.duration);
          if (gif) {
            console.log(`[GIF +18] GIF joint pour /${actionName} (« ${text} », ${Math.round(gif.length / 1024)} Ko, tags : ${(g.tags || []).slice(0, 5).join(', ')})`);
            if (!background) lastServed.set(actionName, { id: g.id, file: path.join(GIF_DIR, slug(text), `${g.id}.gif`) });
            return attach(gif, 'gif');
          }
        }
      }
      return null;
    };

    // Réponse instantanée depuis le cache disque dès qu'au moins 2 GIF existent, avec enrichissement en arrière-plan
    const cached = queries.flatMap(cachedGifs);
    const fromCache = () => {
      const file = cached[Math.floor(Math.random() * cached.length)];
      lastServed.set(actionName, { id: path.basename(file, '.gif'), file });
      return attach(fs.readFileSync(file), 'gif');
    };
    if (cached.length >= 1) {
      // Collection enrichie en arrière-plan (un téléchargement à la fois, jusqu'à 30 GIF par recherche)
      if (cached.length < 30 && !refilling.has(actionName)) {
        refilling.add(actionName);
        setImmediate(() => { fetchOneClip(true).catch(() => {}).finally(() => refilling.delete(actionName)); });
      }
      return fromCache();
    }

    const fresh = await fetchOneClip();
    if (fresh) return fresh;

    // Réseau ou RedGifs en échec : un GIF déjà converti plutôt que rien
    if (cached.length) return fromCache();
    console.log(`[GIF +18] Aucun clip trouvé pour /${actionName} (${queries.join(', ')})`);
  } catch (err) {
    console.warn('[GIF +18]', err.message);
  }
  return null;
}

module.exports = { allowedHere, banLast, hasFfmpeg, fetchNsfwClip, search, toGif, SEARCH, REQUIRED, BLOCKED };
