import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { openDb, DB_NAME } from '../src/persist/db.js';
import {
  SAVE_VERSION, createPosterRecord, validateSession, validatePoster, migrate,
} from '../src/persist/schema.js';
import {
  loadOrCreateSession, saveSession, savePoster, flushAll, createSaver, resetProgress,
  newSession, loadPrefs, savePrefs, isPersistent,
} from '../src/persist/session.js';

function mockLocalStorage() {
  const m = new Map();
  const ls = {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  };
  Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });
  return ls;
}

const levelData = (n) => ({ level: n, objects: [{ id: 'a' }] });
const dbNames = async () => (await globalThis.indexedDB.databases()).map((d) => d.name);

let ls;
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  ls = mockLocalStorage();
});

describe('save and reload', () => {
  it('first load is new and persisted; reload restores identical session and posters', async () => {
    const first = await loadOrCreateSession({ orientation: 'portrait' });
    expect(first.status).toBe('new');
    expect(first.session.seed).toMatch(/^[0-9a-f]{32}$/);
    expect(validateSession(first.session).ok).toBe(true);

    const s = first.session;
    s.currentLevel = 3;
    s.highestCompleted = 2;
    s.archiveOrder = [1, 2];
    s.camera = { mode: 'archive', focusLevel: 2, archiveScrollY: 120.5, zoom: 0.4 };
    saveSession(s);
    const p1 = createPosterRecord({ sessionId: s.sessionId, level: 1, levelData: levelData(1) });
    p1.completed = true; p1.completedAt = 123; p1.solvedTransforms = { a: { x: 1, y: 2, rot: 0.5 } };
    const p3 = createPosterRecord({ sessionId: s.sessionId, level: 3, levelData: levelData(3) });
    p3.player.transforms = { a: { x: 5, y: 6, rot: 1 } };
    p3.player.undo = [{ a: { x: 0, y: 0, rot: 0 } }];
    p3.player.runs = 2;
    savePoster(p1);
    savePoster(p3);
    await flushAll();

    const again = await loadOrCreateSession({ orientation: 'landscape' });
    expect(again.status).toBe('restored');
    expect(again.session).toEqual(s);
    expect(again.session.posterOrientation).toBe('portrait');
    expect(again.session.currentLevel).toBe(3);
    expect([...again.posters.keys()].sort()).toEqual([1, 3]);
    expect(again.posters.get(1)).toEqual(p1);
    expect(again.posters.get(3)).toEqual(p3);
    expect(isPersistent()).toBe(true);
  });
});

describe('corruption and versions', () => {
  it('corrupt session: backup in kv, fresh session, status reported', async () => {
    const first = await loadOrCreateSession();
    const db = await openDb();
    await db.put('meta', { version: 1, sessionId: 5, seed: 'nope' }, 'session');
    db.close();
    const out = await loadOrCreateSession();
    expect(out.status).toBe('recovered-from-corruption');
    expect(out.session.seed).not.toBe(first.session.seed);
    expect(out.posters.size).toBe(0);
    const check = await openDb();
    const keys = (await check.getAll('kv'));
    expect(keys.length).toBe(1);
    expect(keys[0].session.seed).toBe('nope');
    check.close();
  });

  it('corrupt poster is dropped and backed up; session kept', async () => {
    const first = await loadOrCreateSession();
    const sid = first.session.sessionId;
    const db = await openDb();
    await db.put('posters', createPosterRecord({ sessionId: sid, level: 1, levelData: levelData(1) }));
    await db.put('posters', { version: 1, sessionId: sid, level: 2, levelData: 'bad' });
    db.close();
    const out = await loadOrCreateSession();
    expect(out.status).toBe('recovered-from-corruption');
    expect(out.session.sessionId).toBe(sid);
    expect([...out.posters.keys()]).toEqual([1]);
    const check = await openDb();
    expect(await check.get('posters', [sid, 2])).toBeUndefined();
    expect((await check.getAll('kv')).length).toBe(1);
    check.close();
  });

  it('future version is unreadable: backed up, not silently overwritten', async () => {
    const first = await loadOrCreateSession();
    const db = await openDb();
    const future = { ...first.session, version: SAVE_VERSION + 1, extra: 'x' };
    await db.put('meta', future, 'session');
    db.close();
    expect(migrate(future)).toMatchObject({ ok: false, reason: 'future-version' });
    const out = await loadOrCreateSession();
    expect(out.status).toBe('recovered-from-corruption');
    const check = await openDb();
    const backups = await check.getAll('kv');
    expect(backups[0].session.version).toBe(SAVE_VERSION + 1);
    expect(backups[0].session.extra).toBe('x');
    check.close();
  });

  it('migrates a v0 session and poster on load', async () => {
    const seed = 'ab'.repeat(16);
    const v0 = { seed, level: 4, done: [3, 1, 2], orient: 'portrait', created: 1000 };
    const m = migrate(v0);
    expect(m).toMatchObject({ ok: true, fromVersion: 0, migrated: true });
    expect(validateSession(m.value).ok).toBe(true);
    expect(m.value).toMatchObject({ version: 1, currentLevel: 4, highestCompleted: 3, archiveOrder: [1, 2, 3], posterOrientation: 'portrait' });
    expect(migrate(v0).value.sessionId).toBe(m.value.sessionId);

    const db = await openDb();
    await db.put('meta', v0, 'session');
    await db.put('posters', { sessionId: m.value.sessionId, level: 1, data: levelData(1), positions: { a: { x: 1, y: 1, rot: 0 } }, done: true, version: 0 });
    db.close();
    const out = await loadOrCreateSession();
    expect(out.status).toBe('restored');
    expect(out.session.currentLevel).toBe(4);
    const p = out.posters.get(1);
    expect(validatePoster(p).ok).toBe(true);
    expect(p.completed).toBe(true);
    expect(p.solvedTransforms.a.x).toBe(1);
    const check = await openDb();
    expect((await check.get('meta', 'session')).version).toBe(SAVE_VERSION);
    check.close();
  });

  it('validators are strict on types and tolerant of extra fields', () => {
    const s = { ...newSession(), extra: 1 };
    expect(validateSession(s).ok).toBe(true);
    expect(validateSession({ ...s, currentLevel: '2' }).errors.join()).toMatch(/currentLevel/);
    expect(validateSession({ ...s, camera: { ...s.camera, mode: 'x' } }).ok).toBe(false);
    expect(validatePoster({ ...createPosterRecord({ sessionId: 's', level: 1, levelData: {} }), extra: 1 }).ok).toBe(true);
    expect(validatePoster({ ...createPosterRecord({ sessionId: 's', level: 0, levelData: {} }) }).ok).toBe(false);
  });
});

describe('resetProgress', () => {
  it('clears only game data and yields a new seed', async () => {
    const foreign = await new Promise((res, rej) => {
      const r = globalThis.indexedDB.open('other-site-db', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('x');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    foreign.close();
    ls.setItem('other:key', 'keep');
    ls.setItem('theme', 'dark');
    savePrefs({ sound: false });

    const first = await loadOrCreateSession();
    savePoster(createPosterRecord({ sessionId: first.session.sessionId, level: 1, levelData: levelData(1) }));
    await flushAll();
    expect(await dbNames()).toContain(DB_NAME);

    const out = await resetProgress();
    expect(out.status).toBe('new');
    expect(out.session.seed).not.toBe(first.session.seed);
    expect(out.posters.size).toBe(0);
    expect(ls.getItem('other:key')).toBe('keep');
    expect(ls.getItem('theme')).toBe('dark');
    expect(ls.getItem('haubau:prefs')).toBeNull();
    expect(loadPrefs()).toEqual({});
    expect(await dbNames()).toContain('other-site-db');

    const reload = await loadOrCreateSession();
    expect(reload.session.seed).toBe(out.session.seed);
    expect(reload.posters.size).toBe(0);
  });
});

describe('fallbacks and helpers', () => {
  afterEach(() => { globalThis.indexedDB = new IDBFactory(); });

  it('uses memory when indexedDB is unavailable', async () => {
    globalThis.indexedDB = undefined;
    const out = await loadOrCreateSession();
    expect(out.status).toBe('memory-only');
    expect(isPersistent()).toBe(false);
    savePoster(createPosterRecord({ sessionId: out.session.sessionId, level: 1, levelData: levelData(1) }));
    await flushAll();
    const r = await resetProgress();
    expect(r.status).toBe('memory-only');
    expect(r.session.seed).not.toBe(out.session.seed);
  });

  it('uses memory when open fails', async () => {
    globalThis.indexedDB = { open() { throw new Error('denied'); } };
    const out = await loadOrCreateSession();
    expect(out.status).toBe('memory-only');
  });

  it('prefs round-trip and tolerate disabled storage', () => {
    expect(savePrefs({ a: 1 })).toBe(true);
    expect(loadPrefs()).toEqual({ a: 1 });
    Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('disabled'); }, configurable: true });
    expect(savePrefs({ a: 2 })).toBe(false);
    expect(loadPrefs()).toEqual({});
  });

  it('saver coalesces per key and flushes on demand', async () => {
    vi.useFakeTimers();
    const writes = [];
    const saver = createSaver(100, async (k, v) => void writes.push([k, v]));
    saver.queue('a', 1); saver.queue('a', 2); saver.queue('b', 3);
    expect(saver.pendingCount()).toBe(2);
    expect(writes).toEqual([]);
    vi.advanceTimersByTime(100);
    await Promise.resolve();
    expect(writes).toEqual([['a', 2], ['b', 3]]);
    saver.queue('a', 4);
    await saver.flush();
    expect(writes.at(-1)).toEqual(['a', 4]);
    vi.advanceTimersByTime(500);
    expect(writes.length).toBe(3);
    saver.queue('c', 5);
    saver.discard();
    vi.advanceTimersByTime(500);
    expect(writes.length).toBe(3);
    vi.useRealTimers();
  });
});
