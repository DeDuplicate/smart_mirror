'use strict';

const crypto = require('crypto');
const { Router } = require('express');
const router = Router();

// ---------------------------------------------------------------------------
// Token encryption (AES-256-GCM)
// ---------------------------------------------------------------------------
const ALGO = 'aes-256-gcm';
const IV_LEN = 12; // 96-bit IV recommended for GCM

/**
 * Derive (or retrieve) the 256-bit encryption key used for token storage.
 * Priority: TOKEN_SECRET env var > config table > auto-generate and persist.
 * The key is derived via SHA-256 so any-length secret becomes 32 bytes.
 */
let _encKeyCache = null;
function getEncryptionKey(db) {
  if (_encKeyCache) return _encKeyCache;

  let secret = process.env.TOKEN_SECRET;

  if (!secret) {
    // Try config table
    const row = db
      .prepare("SELECT value FROM config WHERE key = 'token_secret'")
      .get();
    if (row) {
      secret = row.value;
    } else {
      // Auto-generate and persist
      secret = crypto.randomBytes(32).toString('hex');
      db.prepare(
        "INSERT INTO config (key, value) VALUES ('token_secret', ?)"
      ).run(secret);
    }
  }

  _encKeyCache = crypto.createHash('sha256').update(secret).digest();
  return _encKeyCache;
}

/**
 * Encrypt a plaintext string.
 * Returns "iv:authTag:ciphertext" as hex-encoded segments.
 */
function encryptToken(db, plaintext) {
  if (!plaintext) return plaintext;
  const key = getEncryptionKey(db);
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypt a token previously encrypted by encryptToken().
 * Backward compatible: if the value has no ":" separators, return as-is (plaintext).
 */
function decryptToken(db, encrypted) {
  if (!encrypted) return encrypted;
  // Backward compat: plaintext tokens won't contain ":"
  if (!encrypted.includes(':')) return encrypted;

  const parts = encrypted.split(':');
  if (parts.length !== 3) return encrypted; // not our format, treat as plaintext

  const [ivHex, tagHex, cipherHex] = parts;
  try {
    const key = getEncryptionKey(db);
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const ciphertext = Buffer.from(cipherHex, 'hex');
    const decipher = crypto.createDecipheriv(ALGO, key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    // Decryption failed — value may actually be plaintext that coincidentally
    // contained colons (very unlikely for OAuth tokens, but safe fallback).
    return encrypted;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const SPOTIFY_AUTH_ENDPOINT = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_ENDPOINT = 'https://accounts.spotify.com/api/token';
const SPOTIFY_ME_ENDPOINT = 'https://api.spotify.com/v1/me';

function getConfigValue(db, key) {
  try {
    const row = db.prepare('SELECT value FROM config WHERE key = ?').get(key);
    if (!row || row.value == null) return '';
    try {
      const parsed = JSON.parse(row.value);
      return typeof parsed === 'string' ? parsed : String(row.value);
    } catch {
      return String(row.value);
    }
  } catch {
    return '';
  }
}

function getSpotifyCredentials(db) {
  const clientId = (
    process.env.SPOTIFY_CLIENT_ID ||
    getConfigValue(db, 'spotifyClientId') ||
    ''
  ).trim();
  const clientSecret = (
    process.env.SPOTIFY_CLIENT_SECRET ||
    getConfigValue(db, 'spotifyClientSecret') ||
    ''
  ).trim();
  return { clientId, clientSecret };
}

function spotifyRedirectUri(req) {
  if (process.env.SPOTIFY_REDIRECT_URI) {
    return process.env.SPOTIFY_REDIRECT_URI;
  }
  const proto = req.protocol;
  const host = req.get('host');
  return `${proto}://${host}/api/auth/spotify/callback`;
}

function frontendReturnUrl(req, query) {
  const qs = query ? `?${query}` : '';
  if (process.env.NODE_ENV !== 'production') {
    return `http://localhost:3000/${qs}`;
  }
  const proto = req.protocol;
  const host = req.get('host');
  // Callback hits /api/... — send the user back to the app root, not the API path.
  return `${proto}://${host}/${qs}`;
}

/**
 * Render a minimal, self-closing HTML page for the OAuth popup window.
 * The popup was opened by useAuth's window.open() call, so window.close()
 * is allowed. The real-time connection status update reaches the main app
 * window via the Socket.io "auth:*:linked" event, not this page — this is
 * just a friendly confirmation for the tiny popup itself.
 */
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function renderPopupResultPage({ success, title: rawTitle, message: rawMessage, continueUrl = '/' }) {
  const color = success ? '#2ab58a' : '#e0625a';
  // Callers pass provider-supplied text (?error=, an email). Unescaped, a crafted
  // callback link ran script on the mirror's own origin, with its whole API.
  const title = escapeHtml(rawTitle);
  const message = escapeHtml(rawMessage);
  const continueJs = JSON.stringify(String(continueUrl)).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>
  body { font-family: system-ui, sans-serif; background: #f4f5f7; color: #1a1c2e;
         display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
  .card { text-align: center; padding: 32px; max-width: 360px; }
  .dot { width: 48px; height: 48px; border-radius: 50%; background: ${color}22; color: ${color};
         display: flex; align-items: center; justify-content: center; margin: 0 auto 16px; font-size: 24px; }
  h1 { font-size: 18px; margin: 0 0 8px; }
  p { font-size: 14px; color: #7b7f9e; margin: 0; }
</style>
</head>
<body>
  <div class="card">
    <div class="dot">${success ? '✓' : '✕'}</div>
    <h1>${title}</h1>
    <p>${message}</p>
  </div>
  <script>
    setTimeout(function () {
      if (window.opener && !window.opener.closed) {
        window.close();
        return;
      }
      window.location.replace(${continueJs});
    }, ${success ? 1200 : 2500});
  </script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Token storage helpers (exported for reuse by other routes)
// ---------------------------------------------------------------------------

/**
 * Persist tokens for a provider + email pair.
 */
function storeTokens(db, provider, email, tokens) {
  db.prepare(
    `INSERT OR REPLACE INTO tokens (provider, email, access_token, refresh_token, expires_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    provider,
    email,
    encryptToken(db, tokens.access_token),
    tokens.refresh_token ? encryptToken(db, tokens.refresh_token) : null,
    tokens.expires_at || null
  );
}

/**
 * Retrieve tokens for a given provider + email.
 */
function getTokens(db, provider, email) {
  const row = db
    .prepare('SELECT * FROM tokens WHERE provider = ? AND email = ?')
    .get(provider, email);
  if (row) {
    row.access_token = decryptToken(db, row.access_token);
    row.refresh_token = decryptToken(db, row.refresh_token);
  }
  return row;
}

/**
 * Retrieve all accounts for a given provider.
 */
function getAccountsByProvider(db, provider) {
  const rows = db.prepare('SELECT * FROM tokens WHERE provider = ?').all(provider);
  for (const row of rows) {
    row.access_token = decryptToken(db, row.access_token);
    row.refresh_token = decryptToken(db, row.refresh_token);
  }
  return rows;
}

/**
 * Refresh a Spotify access token.
 */
async function refreshSpotifyToken(db, email, logger) {
  const row = getTokens(db, 'spotify', email);
  if (!row || !row.refresh_token) {
    throw new Error(`No refresh token for Spotify account ${email}`);
  }

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: row.refresh_token,
  });

  const { clientId, clientSecret } = getSpotifyCredentials(db);
  const credentials = Buffer.from(
    `${clientId}:${clientSecret}`
  ).toString('base64');

  const res = await fetch(SPOTIFY_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${credentials}`,
    },
    body,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Spotify token refresh failed (${res.status}): ${text}`);
  }

  const data = await res.json();
  const expiresAt = Date.now() + (data.expires_in || 3600) * 1000;

  storeTokens(db, 'spotify', email, {
    access_token: data.access_token,
    refresh_token: data.refresh_token || row.refresh_token,
    expires_at: expiresAt,
  });

  if (logger) logger.info('Refreshed Spotify token for %s', email);
  return data.access_token;
}

/**
 * Get a valid Spotify access token, refreshing if necessary.
 */
async function getValidSpotifyToken(db, logger) {
  const rows = getAccountsByProvider(db, 'spotify');
  if (rows.length === 0) throw new Error('No Spotify account linked');

  const row = rows[0];
  if (row.expires_at && Date.now() > row.expires_at - 5 * 60 * 1000) {
    return refreshSpotifyToken(db, row.email, logger);
  }
  return row.access_token;
}

// ---------------------------------------------------------------------------
// Spotify OAuth routes
// ---------------------------------------------------------------------------

// GET /api/auth/spotify/status — configured? linked? what redirect URI to register
router.get('/spotify/status', (req, res) => {
  const db = req.app.locals.db;
  const { clientId } = getSpotifyCredentials(db);
  const accounts = getAccountsByProvider(db, 'spotify');
  res.json({
    configured: Boolean(clientId),
    linked: accounts.length > 0,
    email: accounts[0]?.email || null,
    redirectUri: spotifyRedirectUri(req),
  });
});

// GET /api/auth/spotify/url
router.get('/spotify/url', (req, res) => {
  const db = req.app.locals.db;
  const { clientId } = getSpotifyCredentials(db);
  if (!clientId) {
    return res.status(503).json({
      error: 'Spotify OAuth not configured — set Client ID and Secret in Settings',
    });
  }

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: spotifyRedirectUri(req),
    scope: [
      'user-read-playback-state',
      'user-modify-playback-state',
      'user-read-currently-playing',
      'user-read-email',
      'streaming',
    ].join(' '),
    show_dialog: 'false',
  });

  res.json({ url: `${SPOTIFY_AUTH_ENDPOINT}?${params}` });
});

// GET /api/auth/spotify/callback
router.get('/spotify/callback', async (req, res) => {
  const { code, error: oauthError } = req.query;
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;
  const io = req.app.locals.io;
  const continueUrl = frontendReturnUrl(req, 'spotify=linked');

  if (oauthError) {
    logger.error('Spotify OAuth error: %s', oauthError);
    return res.status(400).send(renderPopupResultPage({
      success: false,
      title: 'החיבור לספוטיפיי נכשל',
      message: String(oauthError),
      continueUrl,
    }));
  }
  if (!code) {
    return res.status(400).send(renderPopupResultPage({
      success: false,
      title: 'החיבור לספוטיפיי נכשל',
      message: 'קוד אישור חסר',
      continueUrl,
    }));
  }

  try {
    const { clientId, clientSecret } = getSpotifyCredentials(db);
    const credentials = Buffer.from(
      `${clientId}:${clientSecret}`
    ).toString('base64');

    const tokenBody = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: spotifyRedirectUri(req),
    });

    const tokenRes = await fetch(SPOTIFY_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${credentials}`,
      },
      body: tokenBody,
    });

    if (!tokenRes.ok) {
      const text = await tokenRes.text();
      logger.error('Spotify token exchange failed: %s', text);
      return res.status(502).send(renderPopupResultPage({
        success: false,
        title: 'החיבור לספוטיפיי נכשל',
        message: 'החלפת קוד האישור בטוקן נכשלה',
        continueUrl,
      }));
    }

    const tokenData = await tokenRes.json();
    const expiresAt = Date.now() + (tokenData.expires_in || 3600) * 1000;

    // Get user profile (email)
    const meRes = await fetch(SPOTIFY_ME_ENDPOINT, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    const meData = meRes.ok ? await meRes.json() : { id: 'unknown' };
    const email = meData.email || meData.id;

    storeTokens(db, 'spotify', email, {
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
      expires_at: expiresAt,
    });

    logger.info('Spotify account linked: %s', email);

    if (io) {
      io.emit('auth:spotify:linked', { email, displayName: meData.display_name });
    }

    // The popup closes itself — the main app window is notified via the
    // Socket.io event above, not via this response.
    res.send(renderPopupResultPage({
      success: true,
      title: 'ספוטיפיי חובר בהצלחה',
      message: 'ניתן לסגור חלון זה',
      continueUrl,
    }));
  } catch (err) {
    logger.error('Spotify OAuth callback error: %s', err.message);
    res.status(500).send(renderPopupResultPage({
      success: false,
      title: 'החיבור לספוטיפיי נכשל',
      message: 'שגיאת שרת פנימית',
      continueUrl,
    }));
  }
});

// DELETE /api/auth/spotify — disconnect all Spotify accounts
router.delete('/spotify', (req, res) => {
  const db = req.app.locals.db;
  const io = req.app.locals.io;

  db.prepare("DELETE FROM tokens WHERE provider = 'spotify'").run();

  if (io) io.emit('auth:spotify:unlinked');

  req.app.locals.logger.info('All Spotify accounts disconnected');
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Google OAuth (Calendar two-way sync)
//
// Google only redirects to https on a public host, or to localhost. A phone
// cannot reach the mirror's localhost, and Google's "show a code, approve on
// the phone" device flow does not allow Calendar scopes. So the redirect goes
// to a static relay page (docs/oauth/index.html on GitHub Pages), which sends
// the browser on to the mirror's LAN address carried in `state`. The same flow
// works when signing in on the mirror's own screen (state then says localhost).
// ---------------------------------------------------------------------------
const os = require('os');
const QRCode = require('qrcode');

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_SCOPES = 'openid email https://www.googleapis.com/auth/calendar';
const GOOGLE_REDIRECT_URI =
  process.env.GOOGLE_REDIRECT_URI || 'https://deduplicate.github.io/smart_mirror/oauth/';
const PENDING_TTL_MS = 15 * 60 * 1000;

// nonce -> { phoneOrigin, at }. In memory: a restart just means "scan again".
const pendingGoogle = new Map();

function getGoogleCredentials(db) {
  return {
    clientId: (process.env.GOOGLE_CLIENT_ID || getConfigValue(db, 'googleClientId') || '').trim(),
    clientSecret: (process.env.GOOGLE_CLIENT_SECRET || getConfigValue(db, 'googleClientSecret') || '').trim(),
  };
}

/** The page's origin as a phone on the LAN can reach it: localhost -> this box's LAN IP. */
function lanOrigin(origin) {
  const url = new URL(origin);
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    for (const nets of Object.values(os.networkInterfaces())) {
      const net = (nets || []).find((n) => n.family === 'IPv4' && !n.internal);
      if (net) {
        url.hostname = net.address;
        break;
      }
    }
  }
  return url.origin;
}

function googleAuthUrl(clientId, nonce, returnOrigin) {
  const state = Buffer.from(JSON.stringify({ n: nonce, r: returnOrigin })).toString('base64url');
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: GOOGLE_SCOPES,
    access_type: 'offline',
    prompt: 'consent', // always hand back a refresh token, even on a re-link
    state,
  });
  return `${GOOGLE_AUTH_ENDPOINT}?${params}`;
}

function getPending(nonce) {
  for (const [key, p] of pendingGoogle) {
    if (Date.now() - p.at > PENDING_TTL_MS) pendingGoogle.delete(key);
  }
  return pendingGoogle.get(nonce) || null;
}

async function refreshGoogleToken(db, email, logger) {
  const row = getTokens(db, 'google', email);
  if (!row || !row.refresh_token) throw new Error(`No refresh token for Google account ${email}`);
  const { clientId, clientSecret } = getGoogleCredentials(db);

  const res = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: row.refresh_token,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const text = await res.text();
    const err = new Error(`Google token refresh failed (${res.status}): ${text.slice(0, 200)}`);
    // Revoked, password changed, or a "Testing" consent screen's 7-day expiry.
    if (text.includes('invalid_grant')) err.code = 'reauth';
    throw err;
  }
  const data = await res.json();
  storeTokens(db, 'google', email, {
    access_token: data.access_token,
    refresh_token: row.refresh_token,
    expires_at: Date.now() + (data.expires_in || 3600) * 1000,
  });
  if (logger) logger.info('Refreshed Google token for %s', email);
  return data.access_token;
}

async function getValidGoogleToken(db, email, logger) {
  const row = getTokens(db, 'google', email);
  if (!row) throw new Error(`Google account ${email} is not linked`);
  if (!row.expires_at || Date.now() > row.expires_at - 5 * 60 * 1000) {
    return refreshGoogleToken(db, email, logger);
  }
  return row.access_token;
}

// GET /api/auth/google/status
router.get('/google/status', (req, res) => {
  const db = req.app.locals.db;
  const { clientId, clientSecret } = getGoogleCredentials(db);
  res.json({
    configured: Boolean(clientId && clientSecret),
    redirectUri: GOOGLE_REDIRECT_URI,
    accounts: getAccountsByProvider(db, 'google').map((a) => a.email),
  });
});

// POST /api/auth/google/start  { origin } -> { qrSvg, phoneUrl, screenUrl }
router.post('/google/start', async (req, res) => {
  const db = req.app.locals.db;
  const { clientId, clientSecret } = getGoogleCredentials(db);
  if (!clientId || !clientSecret) {
    return res.status(503).json({ error: 'Google Client ID and Secret are not set' });
  }

  let origin;
  try {
    const url = new URL(String(req.body?.origin || ''));
    if (!/^https?:$/.test(url.protocol)) throw new Error();
    origin = url.origin;
  } catch {
    return res.status(400).json({ error: 'origin must be the page URL' });
  }

  const nonce = crypto.randomBytes(16).toString('hex');
  const phoneOrigin = lanOrigin(origin);
  getPending(''); // prunes expired entries
  pendingGoogle.set(nonce, { phoneOrigin, at: Date.now() });

  // The QR carries a short link back to the mirror, not Google's ~400-char
  // URL, so it stays scannable off a screen.
  const phoneUrl = `${phoneOrigin}/api/auth/google/go/${nonce}`;
  res.json({
    phoneUrl,
    qrSvg: await QRCode.toString(phoneUrl, { type: 'svg', margin: 1 }),
    screenUrl: googleAuthUrl(clientId, nonce, origin),
  });
});

const GOOGLE_FAIL_TITLE = 'החיבור לגוגל נכשל';

// GET /api/auth/google/go/:nonce — the QR target: bounce the phone to Google
router.get('/google/go/:nonce', (req, res) => {
  const pending = getPending(req.params.nonce);
  if (!pending) {
    return res.status(410).send(renderPopupResultPage({
      success: false,
      title: GOOGLE_FAIL_TITLE,
      message: 'הקוד פג תוקף. צרו קוד חדש במראה.',
    }));
  }
  res.redirect(googleAuthUrl(getGoogleCredentials(req.app.locals.db).clientId, req.params.nonce, pending.phoneOrigin));
});

// GET /api/auth/google/callback — reached via the relay page
router.get('/google/callback', async (req, res) => {
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;
  const fail = (status, message) =>
    res.status(status).send(renderPopupResultPage({ success: false, title: GOOGLE_FAIL_TITLE, message }));

  let nonce = '';
  try {
    nonce = JSON.parse(Buffer.from(String(req.query.state || ''), 'base64url').toString()).n;
  } catch { /* falls through to the expired check */ }
  const pending = nonce ? getPending(nonce) : null;

  // Single-use and only for codes this mirror asked for (login CSRF).
  if (!pending) return fail(400, 'הקוד פג תוקף. צרו קוד חדש במראה.');
  pendingGoogle.delete(nonce);
  if (req.query.error) {
    logger.warn('Google OAuth error: %s', String(req.query.error).slice(0, 200));
    return fail(400, req.query.error === 'access_denied' ? 'ההרשאה לא אושרה' : 'Google החזירה שגיאה');
  }

  try {
    const { clientId, clientSecret } = getGoogleCredentials(db);
    const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(req.query.code || ''),
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: GOOGLE_REDIRECT_URI,
        grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!tokenRes.ok) {
      logger.error('Google token exchange failed: %s', await tokenRes.text());
      return fail(502, 'החלפת קוד האישור בטוקן נכשלה');
    }
    const data = await tokenRes.json();
    // Straight from Google's token endpoint over TLS, so the payload needs no signature check.
    const email = JSON.parse(Buffer.from(data.id_token.split('.')[1], 'base64url').toString()).email;

    storeTokens(db, 'google', email, {
      access_token: data.access_token,
      refresh_token: data.refresh_token || getTokens(db, 'google', email)?.refresh_token,
      expires_at: Date.now() + (data.expires_in || 3600) * 1000,
    });
    logger.info('Google account linked: %s', email);
    const io = req.app.locals.io;
    if (io) io.emit('auth:google:linked', { email });

    res.send(renderPopupResultPage({
      success: true,
      title: 'חשבון Google חובר',
      message: `${email} — אפשר לסגור את החלון`,
    }));
  } catch (err) {
    logger.error('Google OAuth callback error: %s', err.message);
    fail(500, 'שגיאת שרת פנימית');
  }
});

// DELETE /api/auth/google/:email — unlink one account and drop its calendars
router.delete('/google/:email', async (req, res) => {
  const db = req.app.locals.db;
  const email = req.params.email;
  const row = getTokens(db, 'google', email);
  if (row?.refresh_token) {
    // Best effort: also remove the mirror from the account's "third-party access" list.
    fetch(`${GOOGLE_REVOKE_ENDPOINT}?token=${encodeURIComponent(row.refresh_token)}`, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
    }).catch(() => {});
  }
  // Its entries in the googleCalendars setting are skipped by /api/calendar/google
  // from now on; the Settings screen prunes them.
  db.prepare("DELETE FROM tokens WHERE provider = 'google' AND email = ?").run(email);

  req.app.locals.logger.info('Google account unlinked: %s', email);
  const io = req.app.locals.io;
  if (io) {
    io.emit('auth:google:unlinked', { email });
    io.emit('calendar:updated');
  }
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------
module.exports = router;

// Named exports for token utilities used by other route modules
module.exports.getValidSpotifyToken = getValidSpotifyToken;
module.exports.getSpotifyCredentials = getSpotifyCredentials;
module.exports.getAccountsByProvider = getAccountsByProvider;
module.exports.refreshSpotifyToken = refreshSpotifyToken;
module.exports.getValidGoogleToken = getValidGoogleToken;
