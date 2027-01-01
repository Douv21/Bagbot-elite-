const { onThreadUpdate } = require('../utils/forums');

module.exports = {
  name: 'threadUpdate',
  async execute(oldThread, newThread) {
    await onThreadUpdate(newThread).catch(error => console.error(`[Forums] Réouverture de « ${newThread.name} » :`, error.message));
  }
};
