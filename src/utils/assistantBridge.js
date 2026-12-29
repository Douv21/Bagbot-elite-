/**
 * Read-only assistant bridge for Bagbot.
 *
 * This router is deliberately separate from the dashboard API. It exposes only
 * non-sensitive Discord structure and requires an explicit high-entropy bearer
 * token. No mutation, message content, member directory, secrets or DB rows are
 * exposed here.
 */
const crypto = require('crypto');
const express = require('express');

const SNOWFLAKE = /^\d{17,20}$/;
function createAssistantBridge(client) {\nconst router = express.Router();

function tokenMatches(expected, supplied) {
  if (!expected || !supplied) return false;
  const a = Buffer.from(String(expected));
  const b = Buffer.from(String(supplied));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function requireAssistantToken(req, res, next) {
  const expected = process.env.BAGBOT_ASSISTANT_TOKEN;
  if (!expected || expected.length < 40) {
    return res.status(503).json({
      success: false,
      error: 'Assistant bridge not configured: set a random BAGBOT_ASSISTANT_TOKEN of at least 40 characters.'
    });
  }

  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer ([^\s]+)$/i);
  if (!match || !tokenMatches(expected, match[1])) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }
  next();
}

function channelSummary(channel) {
  return {
    id: channel.id,
    name: channel.name || 'Sans nom',
    type: channel.type,
    parentId: channel.parentId || null,
    position: Number.isFinite(channel.rawPosition) ? channel.rawPosition : null,
    nsfw: Boolean(channel.nsfw)
  };
}

function roleSummary(role) {
  return {
    id: role.id,
    name: role.name,
    color: role.hexColor,
    position: role.position,
    managed: Boolean(role.managed),
    mentionable: Boolean(role.mentionable)
  };
}

router.use(requireAssistantToken);

router.get('/health', (req, res) => {
  const client = req.app.locals.bagbotClient;
  res.json({
    success: true,
    connected: Boolean(client && client.isReady()),
    bot: client?.user ? { id: client.user.id, username: client.user.username } : null,
    guildCount: client?.guilds?.cache?.size || 0,
    readOnly: true
  });
});

router.get('/guilds', (req, res) => {
  const client = req.app.locals.bagbotClient;
  if (!client || !client.isReady()) {
    return res.status(503).json({ success: false, error: 'Discord client is not ready.' });
  }
  const guilds = client.guilds.cache
    .map(guild => ({
      id: guild.id,
      name: guild.name,
      memberCount: guild.memberCount,
      approximateCreatedAt: guild.createdAt?.toISOString?.() || null
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  res.json({ success: true, count: guilds.length, guilds });
});

router.get('/guilds/:guildId', async (req, res) => {
  const client = req.app.locals.bagbotClient;
  const { guildId } = req.params;
  if (!SNOWFLAKE.test(guildId)) {
    return res.status(400).json({ success: false, error: 'Invalid guild ID.' });
  }
  const guild = client?.guilds?.cache?.get(guildId);
  if (!guild) return res.status(404).json({ success: false, error: 'Guild not found.' });

  await Promise.all([
    guild.channels.fetch().catch(() => null),
    guild.roles.fetch().catch(() => null)
  ]);

  const channels = [...guild.channels.cache.values()]
    .map(channelSummary)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const roles = [...guild.roles.cache.values()]
    .map(roleSummary)
    .sort((a, b) => b.position - a.position);

  res.json({
    success: true,
    guild: {
      id: guild.id,
      name: guild.name,
      ownerId: guild.ownerId,
      memberCount: guild.memberCount,
      channels,
      roles,
      channelCount: channels.length,
      roleCount: roles.length
    }
  });
});

router.get('/guilds/:guildId/commands', (req, res) => {
  const client = req.app.locals.bagbotClient;
  const { guildId } = req.params;
  if (!SNOWFLAKE.test(guildId)) {
    return res.status(400).json({ success: false, error: 'Invalid guild ID.' });
  }
  if (!client?.guilds?.cache?.has(guildId)) {
    return res.status(404).json({ success: false, error: 'Guild not found.' });
  }
  const commands = [...(client.commands?.values?.() || [])].map(command => ({
    name: command.data?.name || null,
    description: command.data?.description || '',
    category: command.category || 'other'
  })).filter(command => command.name);
  res.json({ success: true, count: commands.length, commands });
});

return router;\n}\n\nmodule.exports = createAssistantBridge;
