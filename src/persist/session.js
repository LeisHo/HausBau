// @ts-check
// High-level save/load API: restore-or-create, coalesced writes, reset, small prefs.
import { randomSeedHex } from '../core/rng.js';
import { openDb, deleteDb, createMemoryDb, DB_NAME, STORES } from './db.js';
import { SAVE_VERSION, createSessionRecord, validateSession, validatePoster, migrate } from './schema.js';

/** @typedef {import('./schema.js').SessionRecord} SessionRecord */
/** @typedef {import('./schema.js').PosterRecord} PosterRecord */
/** @typedef {'restored'|'new'|'recovered-from-corruption'|'memory-only'} LoadStatus */
/** @typedef {{session:SessionRecord, posters:Map<number,PosterRecord>, status:LoadStatus}} LoadResult */

export const PREFS_KEY = 'haubau:prefs';
const LS_PREFIX = 'haubau:';
const SESSION_KEY = 'session';

/** @type {import('./db.js').Db|null} */
let db = null;
/** @type {'landscape'|'portrait'} */
let lastOrientation = 'landscape';

/**
 * Coalescing writer: the latest queued value per key is written once after delayMs, or on flush().
 * @param {number} [delayMs]
 * @param {(key:string, value:any) => Promise<void>} [write] defaults to the current game db
 */
export function createSaver(delayMs = 300, write = defaultWrite) {
  /** @type {Map<string, any>} */
  const pending = new Map();
  /** @type {any} */
  let timer = null;
  const stop = () => { if (timer !== null) { clearTimeout(timer); timer = null; } };
  return {
    /** @param {string} key @param {any} value */
    queue(key, value) {
      pending.set(key, value);
      if (timer === null) timer = setTimeout(() => { timer = null; void this.flush(); }, delayMs);
    },
    /** Starts every pending write synchronously, resolves when all settle. */
    flush() {
      stop();
      const jobs = [...pending].map(([k, v]) => write(k, v).catch(() => {}));
      pending.clear();
      return Promise.all(jobs).then(() => {});
    },
    /** Drop queued writes without saving. */
    discard() { stop(); pending.clear(); },
    pendingCount: () => pending.size,
  };
}

function defaultWrite(key, value) {
  if (!db) return Promise.resolve();
  if (key === SESSION_KEY) return db.put('meta', value, SESSION_KEY);
  return db.put('posters', value);
}

const saver = createSaver(300);

/** @param {'landscape'|'portrait'} [orientation] */
export function newSession({ orientation = 'landscape' } = {}) {
  const seed = randomSeedHex();
  return createSessionRecord({ sessionId: randomSeedHex().slice(0, 16), seed, orientation });
}

/** @param {import('./db.js').Db} d @param {any} payload */
async function backupCorrupt(d, payload) {
  let key = `corrupt-backup-${Date.now()}`;
  for (let n = 1; await d.get('kv', key) !== undefined; n++) key = `corrupt-backup-${Date.now()}-${n}`;
  await d.put('kv', payload, key);
}

/** @param {import('./db.js').Db} d @param {{orientation:'landscape'|'portrait'}} o @returns {Promise<LoadResult>} */
async function startFresh(d, { orientation }, status) {
  const session = newSession({ orientation });
  await d.put('meta', session, SESSION_KEY);
  return { session, posters: new Map(), status: d.persistent ? status : 'memory-only' };
}

/**
 * Restore the saved session or start a new one. Never throws.
 * @param {{orientation?:'landscape'|'portrait'}} [opts]
 * @returns {Promise<LoadResult>}
 */
export async function loadOrCreateSession({ orientation = 'landscape' } = {}) {
  lastOrientation = orientation;
  saver.discard();
  if (db) db.close();
  db = await openDb();
  const d = db;
  try {
    const rawSession = await d.get('meta', SESSION_KEY);
    if (rawSession === undefined) {
      await d.clear('posters');
      return await startFresh(d, { orientation }, 'new');
    }
    const rawPosters = await d.getAll('posters');
    const m = migrate(rawSession, 'session');
    const sessionOk = m.ok && validateSession(m.value).ok;
    if (!m.ok || !sessionOk) {
      await backupCorrupt(d, {
        at: Date.now(), reason: m.ok ? 'invalid-session' : m.reason, session: rawSession, posters: rawPosters,
      });
      await d.clear('posters');
      return await startFresh(d, { orientation }, 'recovered-from-corruption');
    }
    const session = /** @type {SessionRecord} */ (m.value);
    lastOrientation = session.posterOrientation;
    if (m.migrated) await d.put('meta', session, SESSION_KEY);

    /** @type {Map<number, PosterRecord>} */
    const posters = new Map();
    const bad = [];
    for (const raw of rawPosters) {
      if (!raw || raw.sessionId !== session.sessionId) continue;
      const pm = migrate(raw, 'poster');
      if (pm.ok && validatePoster(pm.value).ok) {
        posters.set(pm.value.level, pm.value);
        if (pm.migrated) await d.put('posters', pm.value);
      } else bad.push(raw);
    }
    if (bad.length) {
      await backupCorrupt(d, { at: Date.now(), reason: 'invalid-posters', posters: bad });
      for (const b of bad) if (Number.isInteger(b.level)) await d.delete('posters', [b.sessionId, b.level]);
    }
    const status = !d.persistent ? 'memory-only' : bad.length ? 'recovered-from-corruption' : 'restored';
    return { session, posters, status };
  } catch {
    db = createMemoryDb(DB_NAME, 'load failed');
    return startFresh(db, { orientation }, 'memory-only');
  }
}

/** True when saves will survive a reload. */
export const isPersistent = () => !!db && db.persistent;

/** Queue a debounced write; stamps updatedAt. @param {SessionRecord} session */
export function saveSession(session) {
  session.updatedAt = Date.now();
  saver.queue(SESSION_KEY, session);
}

/** Queue a debounced write. @param {PosterRecord} record */
export function savePoster(record) {
  saver.queue(`poster:${record.sessionId}:${record.level}`, record);
}

/** Write everything pending now; call on visibilitychange (hidden) and pagehide. */
export function flushAll() {
  return saver.flush();
}

/** Wire flushAll to page lifecycle events. @returns {() => void} unsubscribe */
export function installAutoFlush(doc = globalThis.document, win = globalThis.window) {
  const onVis = () => { if (doc && doc.visibilityState === 'hidden') void flushAll(); };
  const onHide = () => void flushAll();
  doc?.addEventListener('visibilitychange', onVis);
  win?.addEventListener('pagehide', onHide);
  return () => {
    doc?.removeEventListener('visibilitychange', onVis);
    win?.removeEventListener('pagehide', onHide);
  };
}

/**
 * Delete only this game's data (its database + `haubau:` localStorage keys), then start a new session.
 * @param {{orientation?:'landscape'|'portrait'}} [opts]
 * @returns {Promise<LoadResult>}
 */
export async function resetProgress({ orientation = lastOrientation } = {}) {
  saver.discard();
  if (db) { db.close(); db = null; }
  const outcome = await deleteDb(DB_NAME);
  if (outcome === 'blocked') {
    const d = await openDb();
    for (const s of STORES) await d.clear(s).catch(() => {});
    d.close();
  }
  try {
    const ls = globalThis.localStorage;
    const keys = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k !== null && k.startsWith(LS_PREFIX)) keys.push(k);
    }
    for (const k of keys) ls.removeItem(k);
  } catch { /* storage disabled */ }
  return loadOrCreateSession({ orientation });
}

/** @returns {Record<string, any>} */
export function loadPrefs() {
  try {
    const v = JSON.parse(globalThis.localStorage.getItem(PREFS_KEY) ?? 'null');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/** @param {Record<string, any>} prefs @returns {boolean} whether it was stored */
export function savePrefs(prefs) {
  try {
    globalThis.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

export { SAVE_VERSION };
