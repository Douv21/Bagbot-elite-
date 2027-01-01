/**
 * Remote MCP endpoint for Claude, ChatGPT-compatible MCP clients, Gemini MCP clients
 * and other Streamable HTTP MCP clients.
 * TLS terminates here; the listener binds to Debian's LAN address because
 * the router forwards public TCP/443 to this host's TCP/49602.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const fs = require('fs');
const https = require('https');
const crypto = require('crypto');
const express = require('express');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { createAssistantMcpServer } = require('./utils/assistantMcpServer');
const { runWithClient } = require('./utils/assistantMcpContext');
const { ageVerifyProxy, fixedUrl } = require('./utils/ageVerifyAccess');

const HOST = process.env.BAGBOT_MCP_HTTP_HOST || '192.168.1.133';
const PORT = Number(process.env.BAGBOT_MCP_HTTP_PORT || 49602);
const CERT_PATH = process.env.BAGBOT_MCP_TLS_CERT || '';
const KEY_PATH = process.env.BAGBOT_MCP_TLS_KEY || '';

function loadClientTokens() {
  const tokens = new Map();
  if (process.env.BAGBOT_MCP_HTTP_TOKENS) {
    const parsed = JSON.parse(process.env.BAGBOT_MCP_HTTP_TOKENS);
    for (const [client, token] of Object.entries(parsed)) {
      if (typeof token === 'string' && token.length >= 40) tokens.set(client, token);
    }
  }
  if (!tokens.size && process.env.BAGBOT_MCP_HTTP_TOKEN) {
    tokens.set('shared-legacy', process.env.BAGBOT_MCP_HTTP_TOKEN);
  }
  return tokens;
}

const CLIENT_TOKENS = loadClientTokens();
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error('BAGBOT_MCP_HTTP_PORT invalide.');
if (!CLIENT_TOKENS.size) throw new Error('Définir BAGBOT_MCP_HTTP_TOKENS (un jeton distinct par IA) ou BAGBOT_MCP_HTTP_TOKEN (ancien mode).');
if ([...CLIENT_TOKENS.values()].some(token => token.length < 40)) throw new Error('Chaque jeton MCP doit contenir au moins 40 caractères.');
if (!CERT_PATH || !KEY_PATH) throw new Error('Définir BAGBOT_MCP_TLS_CERT et BAGBOT_MCP_TLS_KEY vers le certificat IP et sa clé privée.');
if (!fs.existsSync(CERT_PATH) || !fs.existsSync(KEY_PATH)) throw new Error('Certificat TLS ou clé privée introuvable.');

function readTlsMaterial() {
  return { cert: fs.readFileSync(CERT_PATH), key: fs.readFileSync(KEY_PATH) };
}
function safeTokenEqual(expected, supplied) {
  if (typeof supplied !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function main() {
  const app = express();
  app.disable('x-powered-by');
  if (fixedUrl()) app.use(ageVerifyProxy()); // page de vérification d'âge, seulement si son adresse passe par ici
  app.use(express.json({ limit: '256kb', strict: true }));

  const rateWindows = new Map();
  app.use('/mcp', (req, res, next) => {
    const match = (req.get('authorization') || '').match(/^Bearer ([^\s]+)$/i);
    if (!match) return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Unauthorized' });
    const identity = [...CLIENT_TOKENS.entries()].find(([, token]) => safeTokenEqual(token, match[1]));
    if (!identity) return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Unauthorized' });

    const clientName = identity[0];
    const now = Date.now();
    let window = rateWindows.get(clientName);
    if (!window || now - window.startedAt >= 60 * 1000) {
      window = { startedAt: now, count: 0 };
      rateWindows.set(clientName, window);
    }
    window.count += 1;
    if (window.count > 120) return res.status(429).json({ error: 'Rate limit exceeded' });
    req.bagbotClient = clientName;
    next();
  });

  // Sans session, la bibliothèque MCP récente refuse de réutiliser un transport : un serveur et un transport par demande
  app.post('/mcp', async (req, res) => {
    console.error('[Bagbot MCP]', req.bagbotClient || 'unknown', 'POST');
    const mcpServer = createAssistantMcpServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => { transport.close().catch(() => null); mcpServer.close().catch(() => null); });
    try {
      await mcpServer.connect(transport);
      await runWithClient(req.bagbotClient, () => transport.handleRequest(req, res, req.body));
    } catch (error) {
      console.error('[Bagbot MCP] Demande impossible :', error.message);
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
    }
  });
  app.all('/mcp', (req, res) => res.status(405).set('Allow', 'POST').end());

  const server = https.createServer({ ...readTlsMaterial(), minVersion: 'TLSv1.2' }, app);
  server.on('error', error => {
    const why = { EADDRNOTAVAIL: `l'adresse ${HOST} n'est plus celle de cette machine (voir BAGBOT_MCP_HTTP_HOST dans .env)`, EADDRINUSE: `le port ${PORT} est déjà pris par un autre programme`, EACCES: `le port ${PORT} est interdit à cet utilisateur` }[error.code];
    console.error('[Bagbot MCP HTTP] Écoute impossible :', why || error.message);
    process.exit(1);
  });
  server.listen(PORT, HOST, () => console.error('[Bagbot MCP HTTP] HTTPS listener ready on ' + HOST + ':' + PORT + '/mcp'));

  // Let's Encrypt IP certificates are short-lived. Reload TLS context when renewed.
  let lastCertMtime = 0;
  let lastKeyMtime = 0;
  function refreshTlsIfChanged() {
    try {
      const certMtime = fs.statSync(CERT_PATH).mtimeMs;
      const keyMtime = fs.statSync(KEY_PATH).mtimeMs;
      if (certMtime === lastCertMtime && keyMtime === lastKeyMtime) return;
      server.setSecureContext(readTlsMaterial());
      lastCertMtime = certMtime;
      lastKeyMtime = keyMtime;
      console.error('[Bagbot MCP HTTP] TLS certificate context reloaded.');
    } catch (error) {
      console.error('[Bagbot MCP HTTP] TLS reload failed:', error.message);
    }
  }
  refreshTlsIfChanged();
  const tlsReloadTimer = setInterval(refreshTlsIfChanged, 30 * 1000);
  tlsReloadTimer.unref();

  function shutdown() {
    clearInterval(tlsReloadTimer);
    server.close(() => process.exit(0));
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(error => {
  console.error('[Bagbot MCP HTTP] Startup failed:', error.stack || error.message || String(error));
  process.exit(1);
});
