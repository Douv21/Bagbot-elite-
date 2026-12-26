const fs = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');
const { getActionGifs, db } = require('../database/db');

const PERSISTENT_GIFS_DIR = path.join(__dirname, '../../data/action_gifs');
const PUBLIC_UPLOADS_DIR = path.join(__dirname, '../../public/uploads');

if (!fs.existsSync(PERSISTENT_GIFS_DIR)) {
  fs.mkdirSync(PERSISTENT_GIFS_DIR, { recursive: true });
}

const NEKOS_MAP = {
  calin: 'hug',
  reconforter: 'hug',
  embrasser: 'kiss',
  caresser: 'cuddle',
  patpat: 'pat',
  gifle: 'slap',
  punir: 'slap',
  chatouiller: 'tickle',
  mordre: 'bite',
  danser: 'dance',
  dormir: 'sleep',
  flirter: 'wink',
  seduire: 'blush',
  rose: 'blush',
  masser: 'cuddle',
  batailleoreiller: 'yeet',
  attrape: 'poke',
  tromper: 'baka',
  oups: 'facepalm',
  cuisiner: 'feed',
  vin: 'smile',
  reveiller: 'poke',
  reanimer: 'hug',
  lit: 'sleep',
  douche: 'blush',
  ordonner: 'smug',
  laisse: 'smug',
  collier: 'blush',
  tirercheveux: 'poke',
  deshabiller: 'blush'
};

const PURRBOT_NSFW_MAP = {
  sodo: ['anal'],
  sucer: ['blowjob'],
  biffle: ['blowjob'],
  '69': ['fuck', 'blowjob', 'pussylick'],
  fuck: ['fuck'],
  orgasme: ['cum', 'fuck'],
  branler: ['cum', 'solo_male'],
  lecher: ['pussylick'],
  doigter: ['pussylick', 'solo'],
  mouiller: ['pussylick', 'solo'],
  orgie: ['threesome_ffm', 'threesome_mmf', 'threesome_fff'],
  spank: ['spank'],
  punir: ['spank'],
  touche: ['yuri', 'solo'],
  agenouiller: ['blowjob']
};

function resolveLocalGifPath(url) {
  if (!url || typeof url !== 'string') return null;
  if (!url.startsWith('/uploads/') && !url.startsWith('/action-gifs/')) return null;

  const filename = path.basename(url);
  if (!filename || filename === '.' || filename === '..') return null;

  const persistentPath = path.join(PERSISTENT_GIFS_DIR, filename);
  if (fs.existsSync(persistentPath)) return persistentPath;

  const uploadPath = path.join(PUBLIC_UPLOADS_DIR, filename);
  if (fs.existsSync(uploadPath)) {
    try {
      fs.copyFileSync(uploadPath, persistentPath);
      return persistentPath;
    } catch (_) {
      return uploadPath;
    }
  }
  return null;
}

function isValidExternalUrl(url) {
  if (!url || typeof url !== 'string') return false;
  if (!url.startsWith('http://') && !url.startsWith('https://')) return false;
  if (url.includes('share.google/')) return false;
  if (url.includes('cdn.discordapp.com/attachments/')) {
    const m = url.match(/[?&]ex=([0-9a-fA-F]+)/);
    if (m) {
      const expMs = parseInt(m[1], 16) * 1000;
      if (expMs < Date.now()) return false;
    }
  }
  return true;
}

async function fetchFallbackGif(actionName) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const nsfwTags = PURRBOT_NSFW_MAP[actionName];
    if (Array.isArray(nsfwTags) && nsfwTags.length > 0) {
      const tag = nsfwTags[Math.floor(Math.random() * nsfwTags.length)];
      const res = await fetch(`https://api.purrbot.site/v2/img/nsfw/${tag}/gif`, { signal: controller.signal });
      if (res.ok) {
        const data = await res.json();
        if (data && !data.error && data.link) return data.link;
      }
      // Secours si purrbot indisponible
      const res2 = await fetch('https://nekobot.xyz/api/image?type=pgif', { signal: controller.signal });
      if (res2.ok) {
        const data2 = await res2.json();
        if (data2 && data2.success && data2.message) return data2.message;
      }
      return null;
    }

    const tag = NEKOS_MAP[actionName] || 'wink';
    const res = await fetch(`https://nekos.best/api/v2/${tag}`, { signal: controller.signal });
    if (res.ok) {
      const data = await res.json();
      if (data && Array.isArray(data.results) && data.results[0]?.url) {
        return data.results[0].url;
      }
    }
  } catch (_) {
    // Ignorer timeout/réseau et continuer sans bloquer la commande
  } finally {
    clearTimeout(timer);
  }
  return null;
}

async function applyActionGif(guildId, actionName, embed, files = [], targetFiles = null) {
  let gifs = [];
  if (guildId) {
    gifs = getActionGifs(guildId, actionName) || [];
  } else {
    try {
      gifs = db.prepare('SELECT * FROM action_gifs WHERE action_name = ?').all(actionName) || [];
    } catch (e) {
      console.error('Erreur lecture gifs en MP:', e);
    }
  }

  // Priorité 1 : GIFs locaux existants (dans data/action_gifs ou public/uploads)
  const localGifs = [];
  const externalGifs = [];
  for (const g of gifs) {
    const localPath = resolveLocalGifPath(g.gif_url);
    if (localPath) {
      localGifs.push(localPath);
    } else if (isValidExternalUrl(g.gif_url)) {
      externalGifs.push(g.gif_url);
    }
  }

  if (localGifs.length > 0) {
    const absPath = localGifs[Math.floor(Math.random() * localGifs.length)];
    const filename = path.basename(absPath);
    files.push(new AttachmentBuilder(absPath, { name: filename }));
    if (Array.isArray(targetFiles)) {
      targetFiles.push(new AttachmentBuilder(absPath, { name: filename }));
    }
    embed.setImage(`attachment://${filename}`);
    return;
  }

  // Priorité 2 : URLs externes valides enregistrées en base
  if (externalGifs.length > 0) {
    const randomUrl = externalGifs[Math.floor(Math.random() * externalGifs.length)];
    embed.setImage(randomUrl);
    return;
  }

  // Priorité 3 : Fallback API thématique selon l'action (purrbot NSFW ciblé / nekos.best SFW)
  const fallbackUrl = await fetchFallbackGif(actionName);
  if (fallbackUrl) {
    embed.setImage(fallbackUrl);
  }
}

module.exports = { applyActionGif, resolveLocalGifPath, PERSISTENT_GIFS_DIR };
