'use strict';

const { Router } = require('express');
const router = Router();

// ---------------------------------------------------------------------------
// Cache helpers
// ---------------------------------------------------------------------------
function getCached(db, key, maxAgeMs) {
  const row = db.prepare('SELECT data, fetched_at FROM cache WHERE key = ?').get(key);
  if (!row) return null;
  if (Date.now() - row.fetched_at > maxAgeMs) return null;
  try {
    return JSON.parse(row.data);
  } catch {
    return null;
  }
}

function setCache(db, key, data) {
  db.prepare(
    'INSERT OR REPLACE INTO cache (key, data, fetched_at) VALUES (?, ?, ?)'
  ).run(key, JSON.stringify(data), Date.now());
}

// ---------------------------------------------------------------------------
// ICS parsing helpers
// ---------------------------------------------------------------------------

/** Unfold ICS lines (lines starting with space/tab are continuations). */
function unfoldIcs(raw) {
  return raw.replace(/\r\n[ \t]/g, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/** Extract VEVENT blocks from ICS text. */
function extractVEvents(icsText) {
  const unfolded = unfoldIcs(icsText);
  const events = [];
  const blocks = unfolded.split('BEGIN:VEVENT');
  for (let i = 1; i < blocks.length; i++) {
    const endIdx = blocks[i].indexOf('END:VEVENT');
    if (endIdx === -1) continue;
    events.push(blocks[i].substring(0, endIdx));
  }
  return events;
}

/** Get a property value from a VEVENT block. Handles params like DTSTART;VALUE=DATE:20250101 */
function getProp(block, name) {
  const lines = block.split('\n');
  for (const line of lines) {
    // Match NAME:value or NAME;params:value
    if (line.startsWith(name + ':') || line.startsWith(name + ';')) {
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;
      return line.substring(colonIdx + 1).trim();
    }
  }
  return null;
}

/** Get the raw line for a property (including params). */
function getPropLine(block, name) {
  const lines = block.split('\n');
  for (const line of lines) {
    if (line.startsWith(name + ':') || line.startsWith(name + ';')) {
      return line.trim();
    }
  }
  return null;
}

/**
 * Parse an ICS date/datetime string.
 * Formats: 20250101 (date), 20250101T120000 (local), 20250101T120000Z (UTC)
 */
function parseIcsDate(val) {
  if (!val) return null;
  // Strip TZID prefix if present (we treat as local)
  const clean = val.replace(/^TZID=[^:]*:/, '');
  if (clean.length === 8) {
    // All-day date: YYYYMMDD
    const y = clean.substring(0, 4);
    const m = clean.substring(4, 6);
    const d = clean.substring(6, 8);
    return { date: `${y}-${m}-${d}`, allDay: true };
  }
  // Datetime: YYYYMMDDTHHMMSS or YYYYMMDDTHHMMSSZ
  const y = clean.substring(0, 4);
  const mo = clean.substring(4, 6);
  const d = clean.substring(6, 8);
  const h = clean.substring(9, 11);
  const mi = clean.substring(11, 13);
  const s = clean.substring(13, 15);
  const isUtc = clean.endsWith('Z');
  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}${isUtc ? 'Z' : ''}`;
  return { date: iso, allDay: false };
}

/** Unescape ICS text values. */
function unescapeIcs(val) {
  if (!val) return '';
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

/**
 * Simple RRULE expansion for DAILY, WEEKLY, MONTHLY, YEARLY.
 * Expands occurrences of a base event within [rangeStart, rangeEnd].
 * Returns an array of { start, end } date pairs.
 */
function expandRRule(rruleLine, baseStart, baseEnd, rangeStart, rangeEnd) {
  if (!rruleLine) return [];

  const props = {};
  rruleLine.split(';').forEach((part) => {
    const [k, v] = part.split('=');
    if (k && v) props[k.toUpperCase()] = v;
  });

  const freq = props.FREQ;
  if (!freq) return [];

  const count = props.COUNT ? parseInt(props.COUNT, 10) : null;
  const until = props.UNTIL ? parseIcsDate(props.UNTIL) : null;
  const interval = props.INTERVAL ? parseInt(props.INTERVAL, 10) : 1;
  const byDay = props.BYDAY ? props.BYDAY.split(',') : null;

  const maxOccurrences = count || 365; // safety limit
  const untilDate = until ? new Date(until.date) : new Date(rangeEnd);
  if (untilDate > new Date(rangeEnd)) untilDate.setTime(new Date(rangeEnd).getTime());

  const rangeStartDate = new Date(rangeStart);
  const rangeEndDate = new Date(rangeEnd);

  const bStart = new Date(baseStart);
  const bEnd = new Date(baseEnd);
  const duration = bEnd.getTime() - bStart.getTime();

  const results = [];
  const DAY_MAP = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

  let current = new Date(bStart);
  let occCount = 0;

  for (let safety = 0; safety < 3650 && occCount < maxOccurrences; safety++) {
    if (current > untilDate) break;

    let include = true;

    // BYDAY filtering for WEEKLY
    if (freq === 'WEEKLY' && byDay) {
      const dayAbbr = Object.keys(DAY_MAP).find((k) => DAY_MAP[k] === current.getDay());
      if (!byDay.includes(dayAbbr)) include = false;
    }

    if (include) {
      const occStart = new Date(current);
      const occEnd = new Date(current.getTime() + duration);

      // Check if occurrence overlaps with range
      if (occEnd >= rangeStartDate && occStart <= rangeEndDate) {
        results.push({
          start: occStart.toISOString(),
          end: occEnd.toISOString(),
        });
      }
      occCount++;
    }

    // Advance to next occurrence
    if (freq === 'DAILY') {
      current.setDate(current.getDate() + (byDay ? 1 : interval));
    } else if (freq === 'WEEKLY') {
      if (byDay) {
        // Move day by day to check BYDAY
        current.setDate(current.getDate() + 1);
      } else {
        current.setDate(current.getDate() + 7 * interval);
      }
    } else if (freq === 'MONTHLY') {
      current.setMonth(current.getMonth() + interval);
    } else if (freq === 'YEARLY') {
      current.setFullYear(current.getFullYear() + interval);
    } else {
      break; // unsupported frequency
    }
  }

  return results;
}

/**
 * Parse a full ICS feed and return normalized event objects.
 * @param {string} icsText  Raw ICS content
 * @param {string} calName  Calendar display name
 * @param {string} color    Calendar color key
 * @param {string} rangeStart  ISO date range start
 * @param {string} rangeEnd    ISO date range end
 */
function parseIcsFeed(icsText, calName, color, rangeStart, rangeEnd) {
  const vevents = extractVEvents(icsText);
  const events = [];

  for (const block of vevents) {
    const uid = getProp(block, 'UID') || `ics-${Date.now()}-${Math.random()}`;
    const summary = unescapeIcs(getProp(block, 'SUMMARY')) || '(No title)';
    const description = unescapeIcs(getProp(block, 'DESCRIPTION')) || '';
    const location = unescapeIcs(getProp(block, 'LOCATION')) || '';

    const dtStartLine = getPropLine(block, 'DTSTART');
    const dtEndLine = getPropLine(block, 'DTEND');
    const rruleProp = getProp(block, 'RRULE');

    // Parse the value after the last colon
    const dtStartVal = dtStartLine ? dtStartLine.substring(dtStartLine.indexOf(':') + 1).trim() : null;
    const dtEndVal = dtEndLine ? dtEndLine.substring(dtEndLine.indexOf(':') + 1).trim() : null;

    const parsedStart = parseIcsDate(dtStartVal);
    if (!parsedStart) continue; // skip events without a start date

    const parsedEnd = dtEndVal ? parseIcsDate(dtEndVal) : parsedStart;
    const allDay = parsedStart.allDay;

    if (rruleProp) {
      // Expand recurring events
      const occurrences = expandRRule(
        rruleProp,
        parsedStart.date,
        parsedEnd.date,
        rangeStart,
        rangeEnd
      );
      for (let i = 0; i < occurrences.length; i++) {
        events.push({
          id: `${uid}_${i}`,
          title: summary,
          summary,
          description,
          location,
          start: allDay ? occurrences[i].start.split('T')[0] : occurrences[i].start,
          end: allDay ? occurrences[i].end.split('T')[0] : occurrences[i].end,
          allDay,
          calendar: calName,
          color,
          source: 'ics',
        });
      }
    } else {
      // Single event — check if it falls within range
      const evStart = new Date(parsedStart.date);
      const evEnd = new Date(parsedEnd.date);
      const rStart = new Date(rangeStart);
      const rEnd = new Date(rangeEnd);

      if (evEnd >= rStart && evStart <= rEnd) {
        events.push({
          id: uid,
          title: summary,
          summary,
          description,
          location,
          start: parsedStart.date,
          end: parsedEnd.date,
          allDay,
          calendar: calName,
          color,
          source: 'ics',
        });
      }
    }
  }

  return events;
}

// ---------------------------------------------------------------------------
// GET /api/calendar/ics?start=&end=
// Fetches configured ICS URLs, parses events, returns merged list
// ---------------------------------------------------------------------------
router.get('/ics', async (req, res) => {
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;

  const start = req.query.start || new Date().toISOString().split('T')[0];
  const end =
    req.query.end ||
    new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  // Read ICS URLs from settings
  let icsUrls = [];
  try {
    const row = db.prepare("SELECT value FROM config WHERE key = 'calendarIcsUrls'").get();
    if (row) {
      icsUrls = JSON.parse(row.value);
    }
  } catch (err) {
    logger.warn('Failed to read calendarIcsUrls setting: %s', err.message);
  }

  if (!Array.isArray(icsUrls) || icsUrls.length === 0) {
    return res.json({ events: [], source: 'ics', message: 'No ICS calendars configured' });
  }

  const cacheKey = `ics:${start}:${end}`;

  // Check cache (5 min). A throw here would reject out of this async handler,
  // which Express 4 does not catch and Node >=15 treats as fatal — degrade to
  // a cache miss instead.
  let cached = null;
  try {
    cached = getCached(db, cacheKey, 5 * 60 * 1000);
  } catch (err) {
    logger.error('ICS cache read error: %s', err.message);
  }

  if (cached) {
    // Background revalidation
    fetchAllIcsEvents(logger, icsUrls, start, end)
      .then((events) => setCache(db, cacheKey, events))
      .catch((err) => logger.error('ICS background revalidation failed: %s', err.message));
    return res.json({ events: cached, source: 'ics-cache' });
  }

  // No cache — fetch synchronously
  try {
    const events = await fetchAllIcsEvents(logger, icsUrls, start, end);
    setCache(db, cacheKey, events);
    res.json({ events, source: 'ics' });
  } catch (err) {
    logger.error('ICS fetch error: %s', err.message);
    res.status(502).json({ error: 'Failed to fetch ICS calendar events' });
  }
});

/**
 * Fetch and parse all configured ICS feeds, merge into a sorted event list.
 */
async function fetchAllIcsEvents(logger, icsUrls, start, end) {
  const results = await Promise.allSettled(
    icsUrls.map(async (cal) => {
      const response = await fetch(cal.url, {
        headers: { 'User-Agent': 'SmartMirror/1.0' },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        throw new Error(`ICS fetch ${cal.name} HTTP ${response.status}`);
      }
      const text = await response.text();
      return parseIcsFeed(text, cal.name || 'Calendar', cal.color || 'mint', start, end);
    })
  );

  const merged = [];
  for (const result of results) {
    if (result.status === 'fulfilled') {
      merged.push(...result.value);
    } else {
      logger.warn('ICS feed fetch failed: %s', result.reason.message);
    }
  }

  // Sort by start time
  merged.sort((a, b) => new Date(a.start) - new Date(b.start));
  return merged;
}

// ---------------------------------------------------------------------------
// POST /api/calendar/ics/refresh
// Force a fresh pull of every configured ICS feed, bypassing the 5 minute
// cache, then tell every connected client to refetch. Used by the manual
// "refresh calendars" button in Settings; the periodic refresh happens on its
// own (frontend polls every 5 min, and this route's cache expires in 5 min).
// ---------------------------------------------------------------------------
router.post('/ics/refresh', async (req, res) => {
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;

  let icsUrls = [];
  try {
    const row = db.prepare("SELECT value FROM config WHERE key = 'calendarIcsUrls'").get();
    if (row) icsUrls = JSON.parse(row.value);
  } catch (err) {
    logger.warn('Failed to read calendarIcsUrls setting: %s', err.message);
  }

  if (!Array.isArray(icsUrls) || icsUrls.length === 0) {
    return res.json({ ok: true, calendars: 0, events: 0, message: 'No ICS calendars configured' });
  }

  // Drop every cached ICS range so the next read cannot be served stale.
  try {
    db.prepare("DELETE FROM cache WHERE key LIKE 'ics:%'").run();
  } catch (err) {
    logger.warn('Failed to clear ICS cache: %s', err.message);
  }

  // Re-warm the range the UI actually asks for (today +/- a month covers the
  // week, month and day views without guessing).
  const now = new Date();
  const start = new Date(now.getTime() - 31 * 24 * 60 * 60 * 1000).toISOString();
  const end = new Date(now.getTime() + 31 * 24 * 60 * 60 * 1000).toISOString();

  try {
    const events = await fetchAllIcsEvents(logger, icsUrls, start, end);
    setCache(db, `ics:${start}:${end}`, events);
    logger.info('ICS manual refresh: %d events from %d calendar(s)', events.length, icsUrls.length);

    const io = req.app.locals.io;
    if (io) io.emit('calendar:updated');

    res.json({
      ok: true,
      calendars: icsUrls.length,
      events: events.length,
      refreshedAt: new Date().toISOString(),
    });
  } catch (err) {
    logger.error('ICS manual refresh failed: %s', err.message);
    res.status(502).json({ error: 'Failed to refresh calendars' });
  }
});

// ---------------------------------------------------------------------------
// Local editable events (SQLite)
// ---------------------------------------------------------------------------

const VALID_COLORS = new Set(['mint', 'lav', 'coral', 'gold']);

function normalizeColor(value) {
  if (value === 'lavender') return 'lav';
  return VALID_COLORS.has(value) ? value : 'mint';
}

function rowToLocalEvent(row) {
  return {
    id: row.id,
    title: row.title,
    summary: row.title,
    description: row.description || '',
    location: row.location || '',
    start: row.start,
    end: row.end,
    allDay: row.all_day === 1,
    calendar: 'local',
    color: normalizeColor(row.color),
    source: 'local',
  };
}

function parseEventInstant(value, allDay, endOfDay) {
  const raw = String(value || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T${endOfDay ? '23:59:59' : '00:00:00'}`);
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function eventOverlapsRange(ev, rangeStart, rangeEnd) {
  const start = parseEventInstant(ev.start, ev.allDay, false);
  let end = parseEventInstant(ev.end || ev.start, ev.allDay, true);
  if (!start) return false;
  if (!end || end < start) {
    end = new Date(start);
    if (ev.allDay) end.setDate(end.getDate() + 1);
    else end.setHours(end.getHours() + 1);
  }
  return end >= rangeStart && start <= rangeEnd;
}

function validateEventBody(body, { partial = false } = {}) {
  const out = {};

  if (body.title !== undefined || !partial) {
    const title = String(body.title || '').trim();
    if (!title) return { error: 'Title is required' };
    out.title = title;
  }
  if (body.description !== undefined || !partial) {
    out.description = String(body.description || '');
  }
  if (body.location !== undefined || !partial) {
    out.location = String(body.location || '');
  }
  if (body.color !== undefined || !partial) {
    out.color = normalizeColor(body.color);
  }
  if (body.allDay !== undefined || body.all_day !== undefined || !partial) {
    out.allDay = !!(body.allDay ?? body.all_day);
  }
  if (body.start !== undefined || !partial) {
    const start = String(body.start || '').trim();
    if (!start) return { error: 'Start is required' };
    out.start = start;
  }
  if (body.end !== undefined || !partial) {
    out.end = String(body.end || body.start || '').trim();
  }

  return { value: out };
}

function emitCalendarUpdated(req) {
  const io = req.app.locals.io;
  if (io) io.emit('calendar:updated');
}

// ---------------------------------------------------------------------------
// Google Calendar, two-way. Accounts are linked in routes/auth.js. Which
// calendars the mirror shows is the googleCalendars setting
// ([{ account, id, name, color, writable }]); new events go to the calendar the
// editor picked, else the googleDefaultCalendar setting ("<account>|<calendarId>",
// '' = the mirror's own local calendar). iCal feeds stay as the read-only option.
// ---------------------------------------------------------------------------
const auth = require('./auth');

const GCAL_API = 'https://www.googleapis.com/calendar/v3';
const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

function readSetting(db, key) {
  return db.prepare('SELECT value FROM config WHERE key = ?').get(key)?.value ?? '';
}

function selectedGoogleCalendars(db) {
  try {
    const cals = JSON.parse(readSetting(db, 'googleCalendars') || '[]');
    return Array.isArray(cals) ? cals : [];
  } catch {
    return [];
  }
}

function googleCalendarFor(db, account, calendarId) {
  return (
    selectedGoogleCalendars(db).find((c) => c.account === account && c.id === calendarId) ||
    { account, id: calendarId, name: 'Google', color: 'mint', writable: true }
  );
}

async function gcal(db, logger, account, path, { method = 'GET', body } = {}) {
  const token = await auth.getValidGoogleToken(db, account, logger);
  const res = await fetch(GCAL_API + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  // 410 on a delete: already gone on Google's side, which is what was wanted.
  if (res.status === 204 || (method === 'DELETE' && res.status === 410)) return null;
  if (!res.ok) throw new Error(`Google Calendar ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

// The event's home rides in its id, so PATCH/DELETE /events/:id need no lookup.
function googleEventId(account, calendarId, eventId) {
  return 'g:' + Buffer.from(JSON.stringify([account, calendarId, eventId])).toString('base64url');
}

function parseGoogleEventId(id) {
  if (!String(id).startsWith('g:')) return null;
  try {
    const [account, calendarId, eventId] = JSON.parse(Buffer.from(id.slice(2), 'base64url').toString());
    return account && calendarId && eventId ? { account, calendarId, eventId } : null;
  } catch {
    return null;
  }
}

function fromGoogle(ev, cal) {
  const allDay = Boolean(ev.start?.date);
  const title = ev.summary || '(No title)';
  return {
    id: googleEventId(cal.account, cal.id, ev.id),
    title,
    summary: title,
    description: ev.description || '',
    location: ev.location || '',
    start: allDay ? ev.start.date : ev.start?.dateTime,
    end: allDay ? ev.end?.date : ev.end?.dateTime,
    allDay,
    calendar: cal.name,
    color: normalizeColor(ev.extendedProperties?.private?.mirrorColor || cal.color),
    source: 'google',
    editable: Boolean(cal.writable),
  };
}

function nextDayKey(key) {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Editor fields (validateEventBody output) -> Google event body. A PATCH merges
 * nested objects, so switching between timed and all-day must null the other form.
 */
function toGoogle(ev, { patch = false } = {}) {
  const clear = patch ? null : undefined;
  const body = {};
  if (ev.title !== undefined) body.summary = ev.title;
  if (ev.description !== undefined) body.description = ev.description;
  if (ev.location !== undefined) body.location = ev.location;
  if (ev.color !== undefined) body.extendedProperties = { private: { mirrorColor: ev.color } };
  if (ev.start !== undefined) {
    if (ev.allDay) {
      const start = ev.start.slice(0, 10);
      let end = String(ev.end || ev.start).slice(0, 10);
      if (end <= start) end = nextDayKey(start); // all-day end is exclusive and must be later
      body.start = { date: start, dateTime: clear, timeZone: clear };
      body.end = { date: end, dateTime: clear, timeZone: clear };
    } else {
      body.start = { dateTime: ev.start, timeZone: TIME_ZONE, date: clear };
      body.end = { dateTime: ev.end || ev.start, timeZone: TIME_ZONE, date: clear };
    }
  }
  return body;
}

/** PATCH or DELETE one Google event and answer the request. Never rejects. */
async function writeGoogleEvent(req, res, g, method, body) {
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;
  try {
    const path = `/calendars/${encodeURIComponent(g.calendarId)}/events/${encodeURIComponent(g.eventId)}`;
    const data = await gcal(db, logger, g.account, path, { method, body });
    emitCalendarUpdated(req);
    if (method === 'DELETE') return res.json({ ok: true });
    res.json(fromGoogle(data, googleCalendarFor(db, g.account, g.calendarId)));
  } catch (err) {
    logger.error('Google event %s failed: %s', method, err.message);
    res.status(502).json({ error: 'Google Calendar refused the change' });
  }
}

// GET /api/calendar/google?start=&end=
router.get('/google', async (req, res) => {
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;
  const timeMin = new Date(req.query.start || Date.now());
  const timeMax = new Date(req.query.end || Date.now() + 7 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(timeMin.getTime()) || Number.isNaN(timeMax.getTime())) {
    return res.status(400).json({ error: 'Invalid start or end' });
  }

  try {
    const linked = new Set(auth.getAccountsByProvider(db, 'google').map((a) => a.email));
    const cals = selectedGoogleCalendars(db).filter((c) => linked.has(c.account));
    const lists = await Promise.all(
      cals.map(async (cal) => {
        const cacheKey = `google:${cal.account}:${cal.id}:${timeMin.toISOString()}:${timeMax.toISOString()}`;
        try {
          const q = new URLSearchParams({
            timeMin: timeMin.toISOString(),
            timeMax: timeMax.toISOString(),
            singleEvents: 'true', // recurring events arrive expanded, each instance editable
            orderBy: 'startTime',
            maxResults: '2500', // ponytail: one page per calendar; a 6-week range never nears it
          });
          const data = await gcal(db, logger, cal.account, `/calendars/${encodeURIComponent(cal.id)}/events?${q}`);
          const events = (data.items || []).filter((e) => e.status !== 'cancelled').map((e) => fromGoogle(e, cal));
          setCache(db, cacheKey, events);
          return events;
        } catch (err) {
          // Offline or Google down: keep showing (and reminding about) the last good copy.
          logger.warn('Google calendar "%s" fetch failed: %s', cal.name, err.message);
          return getCached(db, cacheKey, Infinity) || [];
        }
      })
    );
    const events = lists.flat().sort((a, b) => new Date(a.start) - new Date(b.start));
    res.json({ events, source: 'google' });
  } catch (err) {
    logger.error('Google calendar fetch error: %s', err.message);
    res.status(500).json({ error: 'Failed to fetch Google Calendar events' });
  }
});

// GET /api/calendar/google/calendars — every calendar each linked account can see
router.get('/google/calendars', async (req, res) => {
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;
  const accounts = await Promise.all(
    auth.getAccountsByProvider(db, 'google').map(async ({ email }) => {
      try {
        const data = await gcal(db, logger, email, '/users/me/calendarList?minAccessRole=reader');
        return {
          email,
          calendars: (data.items || []).map((c) => ({
            id: c.id,
            name: c.summaryOverride || c.summary,
            writable: c.accessRole === 'owner' || c.accessRole === 'writer',
            primary: Boolean(c.primary),
          })),
        };
      } catch (err) {
        logger.warn('Google calendar list for %s failed: %s', email, err.message);
        return { email, calendars: [], error: err.message, needsReconnect: err.code === 'reauth' };
      }
    })
  );
  res.json({ accounts });
});

// GET /api/calendar/events?start=&end=
router.get('/events', (req, res) => {
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;

  try {
    const rangeStart = req.query.start ? new Date(req.query.start) : new Date(0);
    const rangeEnd = req.query.end
      ? new Date(req.query.end)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(rangeStart.getTime()) || Number.isNaN(rangeEnd.getTime())) {
      return res.status(400).json({ error: 'Invalid start or end' });
    }

    const rows = db.prepare('SELECT * FROM calendar_events').all();
    const events = rows
      .map(rowToLocalEvent)
      .filter((ev) => eventOverlapsRange(ev, rangeStart, rangeEnd))
      .sort((a, b) => new Date(a.start) - new Date(b.start));

    res.json({ events, source: 'local' });
  } catch (err) {
    logger.error('Local calendar fetch error: %s', err.message);
    res.status(500).json({ error: 'Failed to fetch local calendar events' });
  }
});

// POST /api/calendar/events
router.post('/events', async (req, res) => {
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;
  const parsed = validateEventBody(req.body || {});
  if (parsed.error) return res.status(400).json({ error: parsed.error });

  // "<account>|<calendarId>" -> that Google calendar; anything else -> local.
  const target = String(req.body.calendar ?? readSetting(db, 'googleDefaultCalendar'));
  const [account, calendarId] = target.split('|');
  const cal = calendarId && selectedGoogleCalendars(db).find((c) => c.account === account && c.id === calendarId);
  if (cal) {
    try {
      const created = await gcal(db, logger, account, `/calendars/${encodeURIComponent(calendarId)}/events`, {
        method: 'POST',
        body: toGoogle(parsed.value),
      });
      logger.info('Google event created in %s', cal.name);
      emitCalendarUpdated(req);
      return res.status(201).json(fromGoogle(created, cal));
    } catch (err) {
      logger.error('Google event create failed: %s', err.message);
      return res.status(502).json({ error: 'Google Calendar refused the event' });
    }
  }

  try {
    const id = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const ev = parsed.value;
    db.prepare(
      `INSERT INTO calendar_events
         (id, title, description, location, start, end, all_day, color)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      ev.title,
      ev.description,
      ev.location,
      ev.start,
      ev.end || ev.start,
      ev.allDay ? 1 : 0,
      ev.color
    );

    const row = db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(id);
    logger.info('Calendar event created: %s', id);
    emitCalendarUpdated(req);
    res.status(201).json(rowToLocalEvent(row));
  } catch (err) {
    logger.error('Calendar event create error: %s', err.message);
    res.status(500).json({ error: 'Failed to create event' });
  }
});

// PATCH /api/calendar/events/:id
router.patch('/events/:id', (req, res) => {
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;
  const id = req.params.id;

  const parsed = validateEventBody(req.body || {}, { partial: true });
  if (parsed.error) return res.status(400).json({ error: parsed.error });

  const g = parseGoogleEventId(id);
  if (g) return writeGoogleEvent(req, res, g, 'PATCH', toGoogle(parsed.value, { patch: true }));

  const existing = db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Event not found' });

  try {
    const next = {
      title: parsed.value.title !== undefined ? parsed.value.title : existing.title,
      description:
        parsed.value.description !== undefined ? parsed.value.description : existing.description,
      location: parsed.value.location !== undefined ? parsed.value.location : existing.location,
      start: parsed.value.start !== undefined ? parsed.value.start : existing.start,
      end: parsed.value.end !== undefined ? parsed.value.end : existing.end,
      allDay:
        parsed.value.allDay !== undefined ? parsed.value.allDay : existing.all_day === 1,
      color: parsed.value.color !== undefined ? parsed.value.color : existing.color,
    };

    db.prepare(
      `UPDATE calendar_events
          SET title = ?, description = ?, location = ?, start = ?, end = ?,
              all_day = ?, color = ?, updated_at = datetime('now')
        WHERE id = ?`
    ).run(
      next.title,
      next.description,
      next.location,
      next.start,
      next.end || next.start,
      next.allDay ? 1 : 0,
      next.color,
      id
    );

    const row = db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(id);
    logger.info('Calendar event updated: %s', id);
    emitCalendarUpdated(req);
    res.json(rowToLocalEvent(row));
  } catch (err) {
    logger.error('Calendar event update error: %s', err.message);
    res.status(500).json({ error: 'Failed to update event' });
  }
});

// DELETE /api/calendar/events/:id
router.delete('/events/:id', (req, res) => {
  const db = req.app.locals.db;
  const logger = req.app.locals.logger;
  const id = req.params.id;

  const g = parseGoogleEventId(id);
  if (g) return writeGoogleEvent(req, res, g, 'DELETE');

  try {
    const result = db.prepare('DELETE FROM calendar_events WHERE id = ?').run(id);
    if (result.changes === 0) return res.status(404).json({ error: 'Event not found' });
    logger.info('Calendar event deleted: %s', id);
    emitCalendarUpdated(req);
    res.json({ ok: true });
  } catch (err) {
    logger.error('Calendar event delete error: %s', err.message);
    res.status(500).json({ error: 'Failed to delete event' });
  }
});

module.exports = router;
