/**
 * Local stdio MCP adapter for Bagbot.
 * Used by local MCP clients and compatible tunnel clients.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { createAssistantMcpServer } = require('./utils/assistantMcpServer');

async function main() {
  const server = createAssistantMcpServer();
  await server.connect(new StdioServerTransport());
}

main().catch(error => {
  // MCP stdio reserves stdout for protocol messages.
  console.error('[Bagbot MCP stdio] ' + (error.stack || error.message || String(error)));
  process.exitCode = 1;
});
