/**
 * Local stdio MCP adapter for Bagbot.
 *
 * It exposes only the read-only assistant bridge over MCP. The adapter binds no
 * network port: OpenAI Secure MCP Tunnel launches it as a child process.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const fetch = require('node-fetch');
const { z } = require('zod');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');

const BASE_URL = (process.env.BAGBOT_ASSISTANT_BASE_URL || 'http://127.0.0.1:49605/assistant/v1').replace(/\/+$/, '');
const TOKEN = process.env.BAGBOT_ASSISTANT_TOKEN || '';
const GUILD_ID = /^\d{17,20}$/;

const server = new McpServer({
  name: 'bagbot-assistant',
  version: '1.0.0'
});

async function request(pathname) {
  if (TOKEN.length < 40) {
    throw new Error('BAGBOT_ASSISTANT_TOKEN absent ou trop court (40 caractères minimum).');
  }

  const response = await fetch(BASE_URL + pathname, {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + TOKEN, Accept: 'application/json' },
    timeout: 10000,
    size: 1024 * 1024
  });

  const body = await response.text();
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error('La passerelle Bagbot a renvoyé une réponse non JSON (HTTP ' + response.status + ').');
  }

  if (!response.ok || data.success === false) {
    throw new Error(data.error || ('Erreur HTTP ' + response.status + ' de la passerelle Bagbot.'));
  }
  return data;
}

function result(data) {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

function toolError(error) {
  return { isError: true, content: [{ type: 'text', text: error.message || 'Erreur de communication avec Bagbot.' }] };
}

server.tool(
  'bagbot_health',
  'Consulte l’état de connexion de Bagbot et le nombre de serveurs Discord. Lecture seule.',
  {},
  async () => {
    try { return result(await request('/health')); }
    catch (error) { return toolError(error); }
  }
);

server.tool(
  'bagbot_list_servers',
  'Liste les serveurs Discord sur lesquels Bagbot est présent. Lecture seule.',
  {},
  async () => {
    try { return result(await request('/guilds')); }
    catch (error) { return toolError(error); }
  }
);

server.tool(
  'bagbot_get_server',
  'Récupère la structure d’un serveur Discord : salons, catégories et rôles. Aucun message ni membre individuel.',
  { guildId: z.string().regex(GUILD_ID, 'Identifiant de serveur Discord invalide.') },
  async ({ guildId }) => {
    try { return result(await request('/guilds/' + encodeURIComponent(guildId))); }
    catch (error) { return toolError(error); }
  }
);

server.tool(
  'bagbot_list_commands',
  'Liste les commandes Discord chargées par Bagbot pour un serveur. Lecture seule.',
  { guildId: z.string().regex(GUILD_ID, 'Identifiant de serveur Discord invalide.') },
  async ({ guildId }) => {
    try { return result(await request('/guilds/' + encodeURIComponent(guildId) + '/commands')); }
    catch (error) { return toolError(error); }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(error => {
  // MCP stdio reserves stdout for protocol messages.
  console.error('[Bagbot MCP] ' + (error.stack || error.message || String(error)));
  process.exitCode = 1;
});
