const fs = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');
const { getActionGifs } = require('../database/db');
const { resolveLocalGifPath } = require('./actionGifHelper');
const { resolveGifUrl, isDirectImage } = require('./gifResolver');

// GIFs de secours fiables (media.giphy.com / nekos.best) par action d'économie
const ECONOMY_FALLBACK_GIFS = {
  pecher: [
    'https://media.giphy.com/media/l0HlBO7eyXzSZkJri/giphy.gif',
    'https://media.giphy.com/media/3o7aCTPPm4OHfRLSH6/giphy.gif',
    'https://media.giphy.com/media/tIk1NLkHzKYBboNhnO/giphy.gif'
  ],
  travailler: [
    'https://media.giphy.com/media/LmNwrBhejkK9EFP504/giphy.gif',
    'https://media.giphy.com/media/XIqCQx02E1U9W/giphy.gif',
    'https://media.giphy.com/media/13HgwGsXF0aiGY/giphy.gif'
  ],
  crime: [
    'https://media.giphy.com/media/3o6MbeZeKPb2rxqNqg/giphy.gif',
    'https://media.giphy.com/media/l2Je0oOcT4cioSIfu/giphy.gif',
    'https://media.giphy.com/media/RYjnzPS8u0jAs/giphy.gif'
  ],
  voler: [
    'https://media.giphy.com/media/3o6MbeZeKPb2rxqNqg/giphy.gif',
    'https://media.giphy.com/media/VHlKSFRTQ7nn81fkv4/giphy.gif',
    'https://media.giphy.com/media/WACn37twaNLuE/giphy.gif'
  ],
  daily: [
    'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
    'https://media.giphy.com/media/67ThRZlYBvibtdF9JH/giphy.gif',
    'https://media.giphy.com/media/LdOyjZ7io5Msw/giphy.gif'
  ],
  piller_banque: [
    'https://media.giphy.com/media/l0Ex6kAKAoFRsFh6M/giphy.gif',
    'https://media.giphy.com/media/xT5LMHxhOfscxPfIfm/giphy.gif',
    'https://media.giphy.com/media/RYjnzPS8u0jAs/giphy.gif'
  ]
};

async function applyEconomyGif(guildId, actionName, embed, files = []) {
  let gifs = [];
  try {
    gifs = (guildId ? getActionGifs(guildId, actionName) : []) || [];
  } catch (_) {}

  const localPaths = [];
  const externalUrls = [];

  for (const g of gifs) {
    const u = String(g?.gif_url || '').trim();
    if (!u) continue;
    const lp = resolveLocalGifPath(u);
    if (lp && fs.existsSync(lp)) {
      localPaths.push(lp);
    } else if (/^https?:\/\//.test(u)) {
      const resolved = await resolveGifUrl(u).catch(() => u);
      if (isDirectImage(resolved)) externalUrls.push(resolved);
    }
  }

  // Priorité 1 : GIF local persistant
  if (localPaths.length > 0) {
    const absPath = localPaths[Math.floor(Math.random() * localPaths.length)];
    const filename = path.basename(absPath);
    files.push(new AttachmentBuilder(absPath, { name: filename }));
    embed.setImage(`attachment://${filename}`);
    return;
  }

  // Priorité 2 : GIF externe configuré en base
  if (externalUrls.length > 0) {
    embed.setImage(externalUrls[Math.floor(Math.random() * externalUrls.length)]);
    return;
  }

  // Priorité 3 : GIF de secours thématique vérifié
  const pool = ECONOMY_FALLBACK_GIFS[actionName] || ECONOMY_FALLBACK_GIFS.travailler;
  if (pool && pool.length > 0) {
    embed.setImage(pool[Math.floor(Math.random() * pool.length)]);
  }
}

module.exports = { applyEconomyGif, ECONOMY_FALLBACK_GIFS };
