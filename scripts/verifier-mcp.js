/** Dit en clair pourquoi Claude n'arrive pas à joindre le bot. Ne change rien et n'affiche aucun jeton. Lancer : node scripts/verifier-mcp.js */
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const env = process.env, host = env.BAGBOT_MCP_HTTP_HOST || '192.168.1.133', port = Number(env.BAGBOT_MCP_HTTP_PORT || 49602), api = Number(env.BOT_API_PORT || 49605);
let problems = 0;
const ok = text => console.log(`✅ ${text}`);
const bad = (text, fix) => { problems++; console.log(`❌ ${text}\n   → ${fix}`); };
const listens = (h, p) => new Promise(done => {
  const socket = net.connect({ host: h, port: p, timeout: 4000 });
  const end = result => { socket.destroy(); done(result); };
  socket.on('connect', () => end(true)).on('error', () => end(false)).on('timeout', () => end(false));
});

(async () => {
  env.BAGBOT_MCP_HTTP_TOKENS || env.BAGBOT_MCP_HTTP_TOKEN ? ok('Jeton MCP présent dans .env') : bad('Aucun jeton MCP dans .env', 'remettre BAGBOT_MCP_HTTP_TOKENS');
  if (env.BAGBOT_MCP_HTTP_TOKENS) try { JSON.parse(env.BAGBOT_MCP_HTTP_TOKENS); } catch (_) { bad('BAGBOT_MCP_HTTP_TOKENS est mal écrit', 'vérifier les guillemets et les accolades dans .env'); }

  const mine = Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address);
  if (host === '0.0.0.0' || mine.includes(host)) ok(`Adresse locale ${host}`);
  else bad(`.env indique ${host}, mais cette machine a ${mine.join(', ') || 'aucune adresse'}`, 'remettre l\'ancienne adresse dans la Freebox (bail DHCP fixe), ou corriger BAGBOT_MCP_HTTP_HOST et la redirection du port 443');

  for (const [name, file] of [['Certificat', env.BAGBOT_MCP_TLS_CERT], ['Clé du certificat', env.BAGBOT_MCP_TLS_KEY]]) {
    if (!file) { bad(`${name} : chemin absent de .env`, 'remettre BAGBOT_MCP_TLS_CERT et BAGBOT_MCP_TLS_KEY'); continue; }
    try {
      const data = fs.readFileSync(file);
      if (name !== 'Certificat') { ok(`${name} lisible`); continue; }
      const end = new Date(new crypto.X509Certificate(data).validTo), date = end.toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });
      end > new Date() ? ok(`Certificat valable jusqu'au ${date}`) : bad(`Certificat expiré depuis le ${date}`, 'lancer : sudo certbot renew');
    } catch (error) {
      bad(`${name} : ${error.code === 'EACCES' ? 'lecture interdite à cet utilisateur' : error.code === 'ENOENT' ? 'fichier introuvable' : error.message} (${file})`, 'envoyer cette ligne à Claude');
    }
  }

  await listens(host, port) ? ok(`Le serveur MCP écoute sur ${host}:${port}`) : bad(`Le serveur MCP ne tourne pas (rien sur ${host}:${port})`, 'le démarrer, après avoir réglé les autres ❌');
  await listens('127.0.0.1', api) ? ok('Le bot répond en local') : bad(`Le bot ne répond pas sur le port ${api}`, 'redémarrer le bot');
  console.log(problems ? `\n${problems} point(s) à régler.` : '\nTout est bon sur cette machine. Si Claude n\'y arrive toujours pas, vérifier dans la Freebox la redirection du port 443 vers ' + `${host}:${port}.`);
})();
