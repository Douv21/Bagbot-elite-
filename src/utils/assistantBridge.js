/**
 * Read-only assistant bridge for Bagbot.
 * Only guild structure and registered command metadata are exposed.
 * No mutations, message content, member directory, secrets or DB rows.
 */
const crypto = require('crypto');
const express = require('express');

const SNOWFLAKE = /^\d{17,20}$/;

function createAssistantBridge(client) {
  const router = express.Router();

  function requireAssistantToken(req, res, next) {
    const expected = process.env.BAGBOT_ASSISTANT_TOKEN;
    if (!expected || expected.length < 40) {
      return res.status(503).json({ success: false, error: 'Assistant bridge not configured.' });
    }
    const match = (req.get('authorization') || '').match(/^Bearer ([^\s]+)$/i);
    if (!match) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const a = Buffer.from(expected);
    const b = Buffer.from(match[1]);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    next();
  }

  router.use(requireAssistantToken);

  router.get('/health', (req, res) => {
    res.json({
      success: true,
      connected: client.isReady(),
      bot: client.user ? { id: client.user.id, username: client.user.username } : null,
      guildCount: client.guilds.cache.size,
      readOnly: true
    });
  });

  router.get('/guilds', (req, res) => {
    if (!client.isReady()) {
      return res.status(503).json({ success: false, error: 'Discord client is not ready.' });
    }
    const guilds = client.guilds.cache.map(guild => ({
      id: guild.id,
      name: guild.name,
      memberCount: guild.memberCount
    })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    res.json({ success: true, count: guilds.length, guilds });
  });

  router.get('/guilds/:guildId', async (req, res) => {
    const { guildId } = req.params;
    if (!SNOWFLAKE.test(guildId)) {
      return res.status(400).json({ success: false, error: 'Invalid guild ID.' });
    }
    const guild = client.guilds.cache.get(guildId);
    if (!guild) return res.status(404).json({ success: false, error: 'Guild not found.' });

    await Promise.all([
      guild.channels.fetch().catch(() => null),
      guild.roles.fetch().catch(() => null)
    ]);
    const channels = [...guild.channels.cache.values()].map(channel => ({
      id: channel.id,
      name: channel.name || 'Sans nom',
      type: channel.type,
      parentId: channel.parentId || null,
      position: Number.isFinite(channel.rawPosition) ? channel.rawPosition : null,
      nsfw: Boolean(channel.nsfw)
    })).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const roles = [...guild.roles.cache.values()].map(role => ({
      id: role.id,
      name: role.name,
      color: role.hexColor,
      position: role.position,
      managed: Boolean(role.managed),
      mentionable: Boolean(role.mentionable)
    })).sort((a, b) => b.position - a.position);

    res.json({
      success: true,
      guild: {
        id: guild.id,
        name: guild.name,
        ownerId: guild.ownerId,
        memberCount: guild.memberCount,
        channelCount: channels.length,
        roleCount: roles.length,
        channels,
        roles
      }
    });
  });

  router.get('/guilds/:guildId/commands', (req, res) => {
    const { guildId } = req.params;
    if (!SNOWFLAKE.test(guildId)) {
      return res.status(400).json({ success: false, error: 'Invalid guild ID.' });
    }
    if (!client.guilds.cache.has(guildId)) {
      return res.status(404).json({ success: false, error: 'Guild not found.' });
    }
    const commands = [...client.commands.values()].map(command => ({
      name: command.data?.name || null,
      description: command.data?.description || '',
      category: command.category || 'other'
    })).filter(command => command.name);
    res.json({ success: true, count: commands.length, commands });
  });

  return router;
}

module.exports = createAssistantBridge;
