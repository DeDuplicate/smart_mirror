'use strict';

const { Router } = require('express');
const fs = require('fs');
const path = require('path');
const router = Router();

function applyHomeAssistantEnv(updates) {
  if (!updates || typeof updates !== 'object') return;
  if (typeof updates.haHost === 'string' && updates.haHost.trim()) {
    process.env.HA_HOST = updates.haHost.trim();
  }
  if (typeof updates.haToken === 'string' && updates.haToken.trim()) {
    process.env.HA_TOKEN = updates.haToken.trim();
  }
}

// Settings the client may set but must never be told back. The value is
// replaced by a `<key>Set` boolean everywhere it would otherwise be returned
// or broadcast, and an empty value on the way in means "keep the one I have".
// spotifyClientSecret was being handed to every LAN client by GET /api/settings
// until it joined this list; nothing in the UI reads it back, only auth.js does.
const SECRET_SETTINGS = ['haToken', 'immichApiKey', 'spotifyClientSecret', 'googleClientSecret'];

function isSecretSetting(key) {
  return SECRET_SETTINGS.includes(key);
}

function secretSetFlag(key) {
  return `${key}Set`;
}

function sanitizeSettingsPatch(updates) {
  const safe = { ...updates };
  for (const key of SECRET_SETTINGS) {
    if (!(key in safe)) continue;
    delete safe[key];
    if (typeof updates[key] === 'string' && updates[key].trim()) {
      safe[secretSetFlag(key)] = true;
    }
  }
  return safe;
}

// ---------------------------------------------------------------------------
// GET /api/settings - all settings from config table
// ---------------------------------------------------------------------------
router.get('/', (req, res) => {
  const db = req.app.locals.db;

  try {
    const rows = db.prepare('SELECT key, value FROM config').all();
    const settings = {};
    for (const row of rows) {
      // Skip internal/secret keys — never send secrets to the client
      if (row.key === 'api_token' || row.key === 'token_secret') continue;
      if (isSecretSetting(row.key)) {
        settings[secretSetFlag(row.key)] = Boolean(row.value);
        continue;
      }

      // Try to parse JSON values, fall back to raw string
      try {
        settings[row.key] = JSON.parse(row.value);
      } catch {
        settings[row.key] = row.value;
      }
    }
    res.json({ settings });
  } catch (err) {
    req.app.locals.logger.error('Settings fetch error: %s', err.message);
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
});

// ---------------------------------------------------------------------------
// PUT /api/settings - bulk update settings
// ---------------------------------------------------------------------------
router.put('/', (req, res) => {
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;

  const updates = req.body;
  if (!updates || typeof updates !== 'object') {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }

  try {
    const upsert = db.prepare(
      'INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)'
    );

    const runBatch = db.transaction((entries) => {
      for (const [key, value] of entries) {
        // Prevent overwriting internal/secret keys via settings endpoint
        if (key === 'api_token' || key === 'token_secret') continue;
        // Empty secret means "leave the existing one" — the UI never re-sends it.
        if (isSecretSetting(key) && (value === '' || value == null)) continue;
        const serialized = typeof value === 'string' ? value : JSON.stringify(value);
        upsert.run(key, serialized);
      }
    });

    runBatch(Object.entries(updates));
    applyHomeAssistantEnv(updates);
    logger.info('Settings bulk updated (%d keys)', Object.keys(updates).length);

    // Notify clients
    const io = req.app.locals.io;
    if (io) io.emit('settings:updated', sanitizeSettingsPatch(updates));

    res.json({ ok: true, updated: Object.keys(updates).length });
  } catch (err) {
    logger.error('Settings bulk update error: %s', err.message);
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

// ---------------------------------------------------------------------------
// PUT /api/settings/:key - update a single setting
// ---------------------------------------------------------------------------
router.put('/:key', (req, res) => {
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;
  const { key } = req.params;

  if (key === 'api_token' || key === 'token_secret') {
    return res.status(403).json({ error: `Cannot modify ${key} via this endpoint` });
  }

  const { value } = req.body;
  if (value === undefined) {
    return res.status(400).json({ error: 'Request body must contain a "value" field' });
  }
  if (isSecretSetting(key) && (value === '' || value == null)) {
    return res.json({ ok: true, key, unchanged: true });
  }

  try {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    db.prepare('INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)').run(
      key,
      serialized
    );

    logger.info('Setting updated: %s', key);
    applyHomeAssistantEnv({ [key]: value });

    const io = req.app.locals.io;
    if (io) io.emit('settings:updated', sanitizeSettingsPatch({ [key]: value }));

    if (isSecretSetting(key)) {
      return res.json({ ok: true, key, [secretSetFlag(key)]: true });
    }
    res.json({ ok: true, key, value });
  } catch (err) {
    logger.error('Setting update error: %s', err.message);
    res.status(500).json({ error: 'Failed to update setting' });
  }
});


// ---------------------------------------------------------------------------
// GET /api/settings/reminder-tones
// Lists user-supplied ringtone files so Settings can offer them alongside the
// built-in synthesised tones. Drop files into backend/data/sounds/reminders/.
// ---------------------------------------------------------------------------
const TONE_DIR = path.join(__dirname, '..', 'data', 'sounds', 'reminders');
const TONE_EXTS = new Set(['.mp3', '.ogg', '.wav', '.m4a']);

router.get('/reminder-tones', (req, res) => {
  const logger = req.app.locals.logger;
  try {
    const files = fs
      .readdirSync(TONE_DIR, { withFileTypes: true })
      .filter((d) => d.isFile() && TONE_EXTS.has(path.extname(d.name).toLowerCase()))
      .map((d) => d.name)
      .sort();
    res.json({
      tones: files.map((name) => ({
        // `file:` prefix is what the frontend switches on to pick the audio
        // path over a synthesised pattern.
        id: `file:${name}`,
        label: path.basename(name, path.extname(name)),
        url: `/api/sounds/reminders/${encodeURIComponent(name)}`,
      })),
    });
  } catch (err) {
    if (err.code !== 'ENOENT') {
      logger.warn('Reminder tone listing failed: %s', err.message);
    }
    res.json({ tones: [] }); // no directory / unreadable -> built-ins only
  }
});

module.exports = router;
