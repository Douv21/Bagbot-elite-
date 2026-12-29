/**
 * Remote MCP endpoint for Claude and other Streamable HTTP MCP clients.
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

const HOST = process.env.BAGBOT_MCP_HTTP_HOST || '192.168.1.133';
const PORT = Number(process.env.BAGBOT_MCP_HTTP_PORT || 49602);
const CERT_PATH = process.env.BAGBOT_MCP_TLS_CERT || '';
const KEY_PATH = process.env.BAGBOT_MCP_TLS_KEY || '';
const TOKEN = process.env.BAGBOT_MCP_HTTP_TOKEN || '';

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error('BAGBOT_MCP_HTTP_PORT invalide.');
if (TOKEN.length < 40) throw new Error('BAGBOT_MCP_HTTP_TOKEN doit contenir au moins 40 caractères.');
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
  app.use(express.json({ limit: '256kb', strict: true }));

  // Claude's outbound IPs may change, so authenticate by a dedicated bearer key.
  const windowMs = 60 * 1000;
  const maxRequests = 120;
  let windowStarted = Date.now();
  let requestCount = 0;
  app.use('/mcp', (req, res, next) => {
    const match = (req.get('authorization') || '').match(/^Bearer ([^\s]+)$/i);
    if (!match || !safeTokenEqual(TOKEN, match[1])) {
      return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Unauthorized' });
    }
    const now = Date.now();
    if (now - windowStarted >= windowMs) { windowStarted = now; requestCount = 0; }
    requestCount += 1;
    if (requestCount > maxRequests) return res.status(429).json({ error: 'Rate limit exceeded' });
    next();
  });

  const mcpServer = createAssistantMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await mcpServer.connect(transport);

  app.post('/mcp', (req, res) => transport.handleRequest(req, res, req.body));
  app.get('/mcp', (req, res) => transport.handleRequest(req, res));
  app.delete('/mcp', (req, res) => transport.handleRequest(req, res));
  app.all('/mcp', (req, res) => res.status(405).set('Allow', 'GET, POST, DELETE').end());

  const server = https.createServer({ ...readTlsMaterial(), minVersion: 'TLSv1.2' }, app);
  server.listen(PORT, HOST, () => console.error('[Bagbot MCP HTTP] HTTPS listener ready on ' + HOST + ':' + PORT + '/mcp'));

  // Let's Encrypt IP certificates are short-lived. Reload the TLS context when
  // the ACME client replaces certificate/key files; no service restart needed.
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
    transport.close().catch(() => null);
    server.close(() => process.exit(0));
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(error => {
  console.error('[Bagbot MCP HTTP] Startup failed:', error.stack || error.message || String(error));
  process.exit(1);
});
