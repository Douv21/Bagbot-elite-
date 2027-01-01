/**
 * Accès HTTPS à la page de vérification d'âge. Les navigateurs n'ouvrent la caméra en direct que sur une page sécurisée,
 * et une pièce d'identité ne doit pas voyager en clair : la passerelle MCP, qui a déjà le certificat du domaine,
 * transmet cette page (et rien d'autre du dashboard) au dashboard local.
 */
const http = require('http');
const https = require('https');

const MAX_BODY = 15 * 1024 * 1024;
const PAGES = { '/verify-age.html': 'GET', '/verify-age': 'GET', '/face/pico.js': 'GET', '/face/verify.js': 'GET', '/face/facefinder.bin': 'GET', '/api/verify-age/session': 'GET', '/api/verify-age/process': 'POST' };

/** Dashboard servi par le bot : même port que dashboard.js. */
const dashboardPort = () => Number(process.env.PORT || 49601);

/** À monter avant la lecture du corps des demandes. */
function ageVerifyProxy() {
  const windows = new Map();
  return (req, res, next) => {
    const path = req.path;
    if (!Object.hasOwn(PAGES, path)) return next();
    if (req.method !== PAGES[path]) return res.status(405).end();
    if (path === '/api/verify-age/process') {
      const now = Date.now(), ip = req.socket.remoteAddress;
      if (windows.size > 1000) for (const [key, w] of windows) if (now - w.at > 60000) windows.delete(key);
      const w = windows.get(ip);
      if (!w || now - w.at > 60000) windows.set(ip, { at: now, count: 1 });
      else if (++w.count > 15) return res.status(429).json({ error: 'Trop d\'essais. Patientez une minute.' });
      if (Number(req.headers['content-length'] || 0) > MAX_BODY) return res.status(413).json({ error: 'Photo trop lourde.' });
    }
    const headers = {};
    for (const name of ['content-type', 'content-length', 'accept']) if (req.headers[name]) headers[name] = req.headers[name];
    const upstream = http.request({ host: '127.0.0.1', port: dashboardPort(), path: req.originalUrl, method: req.method, headers, timeout: 60000 }, answer => {
      res.status(answer.statusCode);
      for (const name of ['content-type', 'content-length', 'cache-control']) if (answer.headers[name]) res.setHeader(name, answer.headers[name]);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      answer.pipe(res);
    });
    const failed = () => { if (!res.headersSent) res.status(502).json({ error: 'Le service de vérification ne répond pas. Réessayez dans un instant.' }); else res.destroy(); };
    upstream.on('timeout', () => upstream.destroy(new Error('délai dépassé')));
    upstream.on('error', failed);
    res.on('close', () => { if (!res.writableFinished) upstream.destroy(); });
    let size = 0;
    req.on('data', chunk => { size += chunk.length; if (size > MAX_BODY) { upstream.destroy(); req.destroy(); } });
    req.pipe(upstream);
  };
}

/** Domaine du certificat de la passerelle, par exemple /etc/letsencrypt/live/mon.domaine.fr/fullchain.pem. */
const certDomain = () => (String(process.env.BAGBOT_MCP_TLS_CERT || '').match(/\/live\/((?:[a-z0-9-]+\.)+[a-z]{2,})\//i) || [])[1] || null;

/** La passerelle locale sert-elle bien la page, avec un certificat valable pour ce domaine ? */
function gatewayReady(domain) {
  return new Promise(resolve => {
    const request = https.get({ host: process.env.BAGBOT_MCP_HTTP_HOST || '192.168.1.133', port: Number(process.env.BAGBOT_MCP_HTTP_PORT || 49602), servername: domain, headers: { host: domain }, path: '/verify-age.html', timeout: 2000 }, res => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    request.on('timeout', () => request.destroy());
    request.on('error', error => { console.warn('[Vérification d\'âge] Passerelle HTTPS indisponible :', error.message); resolve(false); });
  });
}

/** Adresse de base du lien envoyé au membre : réglage AGE_VERIFY_URL, sinon domaine HTTPS, sinon adresse habituelle du dashboard. */
async function ageVerifyBaseUrl() {
  const fixed = String(process.env.AGE_VERIFY_URL || '').trim().replace(/\/+$/, '');
  if (/^https:\/\//.test(fixed)) return fixed;
  const domain = certDomain();
  if (domain && await gatewayReady(domain)) return `https://${domain}`;
  const url = await require('./helpers').getActivePublicUrl();
  if (!/^https:/.test(url)) console.warn('[Vérification d\'âge] Lien non sécurisé : la caméra en direct ne pourra pas s\'ouvrir.');
  return url;
}

module.exports = { ageVerifyProxy, ageVerifyBaseUrl, dashboardPort };
