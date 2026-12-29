const { AsyncLocalStorage } = require('async_hooks');

const clientContext = new AsyncLocalStorage();

function runWithClient(clientName, callback) {
  const safeName = typeof clientName === 'string' && /^[a-z0-9._-]{1,40}$/i.test(clientName)
    ? clientName
    : 'unknown-client';
  return clientContext.run(safeName, callback);
}

function getClient() {
  return clientContext.getStore() || 'stdio';
}

module.exports = { runWithClient, getClient };
