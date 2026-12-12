import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { versionFromSearch, GAME_VERSIONS, LATEST_VERSION } from '../src/core/version.js';
import {
  loadOrCreateSession, savePoster, saveSession, flushAll, resetProgress, loadPrefs, savePrefs,
  setStorageVersion, dbNameFor, lsPrefixFor, lsKeyBelongsTo,
} from '../src/persist/session.js';
import { createPosterRecord } from '../src/persist/schema.js';
import { handleRequest, createLevelClient } from '../src/level/levelWorkerCore.js';
import { attachInteraction } from '../src/game/interaction.js';
import { createLevelState } from '../src/game/levelState.js';
import { layoutButtons, searchWithVersion, buttonNames, V1_MIN_PX, pickV1Look } from '../src/ui/controls.js';
import { contrastHex } from '../src/render/colourUtil.js';
import { iconSvg, GLYPHS_V1, GLYPHS } from '../src/ui/icons.js';

describe('versionFromSearch', () => {
  it('defaults to latest, parses known versions, clamps unknown ones', () => {
    expect(versionFromSearch('')).toBe(LATEST_VERSION);
    expect(versionFromSearch('?dev=1')).toBe(LATEST_VERSION);
    expect(versionFromSearch('?ver=0')).toBe(0);
    expect(versionFromSearch('?ver=1&dev=1')).toBe(1);
    expect(versionFromSearch('?dev=1&ver=0&level=3')).toBe(0);
    for (const bad of ['?ver=', '?ver=abc', '?ver=-1', '?ver=99', '?ver=1.5']) expect(versionFromSearch(bad)).toBe(LATEST_VERSION);
    expect(GAME_VERSIONS).toContain(LATEST_VERSION);
  });
  it('searchWithVersion keeps other params', () => {
    const p = new URLSearchParams(searchWithVersion('?dev=1&level=4&ver=1', 0));
    expect(p.get('ver')).toBe('0'); expect(p.get('dev')).toBe('1'); expect(p.get('level')).toBe('4');
  });
});

describe('worker protocol carries version', () => {
  it('passes version to the generator (default 0) and keys in-flight requests by it', () => {
    const seen = [];
    handleRequest({ id: 1, sessionSeed: 's', level: 1, version: 1 }, (s, l, o) => { seen.push(o.version); return {}; });
    handleRequest({ id: 2, sessionSeed: 's', level: 1 }, (s, l, o) => { seen.push(o.version); return {}; });
    expect(seen).toEqual([1, 0]);
    const sent = [];
    const c = createLevelClient({ postMessage: (m) => sent.push(m) });
    void c.generate({ sessionSeed: 's', level: 1, orientation: 'landscape', version: 0 });
    void c.generate({ sessionSeed: 's', level: 1, orientation: 'landscape', version: 1 });
    expect(sent.map((m) => m.version)).toEqual([0, 1]);
  });
});

function mockLocalStorage() {
  const m = new Map();
  const ls = {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  };
  Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });
  return ls;
}

describe('persistence separated per version', () => {
  let ls;
  beforeEach(() => { globalThis.indexedDB = new IDBFactory(); ls = mockLocalStorage(); });
  afterEach(() => setStorageVersion(0));

  it('names and key ownership', () => {
    expect(dbNameFor(0)).toBe('haubau-poster-game');
    expect(dbNameFor(1)).not.toBe(dbNameFor(0));
    expect(lsKeyBelongsTo('haubau:prefs', 0)).toBe(true);
    expect(lsKeyBelongsTo('haubau:v1:prefs', 0)).toBe(false);
    expect(lsKeyBelongsTo('haubau:v1:prefs', 1)).toBe(true);
    expect(lsKeyBelongsTo('haubau:prefs', 1)).toBe(false);
    expect(lsPrefixFor(1)).toBe('haubau:v1:');
  });

  it('sessions and prefs never mix; reset clears only the active version', async () => {
    setStorageVersion(0);
    const a = await loadOrCreateSession();
    savePrefs({ muted: true });
    setStorageVersion(1);
    const b = await loadOrCreateSession();
    expect(b.session.sessionId).not.toBe(a.session.sessionId);
    expect(loadPrefs()).toEqual({});
    savePrefs({ muted: false, v: 1 });
    expect((await globalThis.indexedDB.databases()).map((d) => d.name).sort()).toEqual([dbNameFor(0), dbNameFor(1)].sort());

    await resetProgress();
    expect(loadPrefs()).toEqual({});
    expect(ls.getItem('haubau:v1:prefs')).toBeNull();
    expect(ls.getItem('haubau:prefs')).not.toBeNull();
    setStorageVersion(0);
    const a2 = await loadOrCreateSession();
    expect(a2.status).toBe('restored');
    expect(a2.session.sessionId).toBe(a.session.sessionId);
    expect(loadPrefs()).toEqual({ muted: true });
    void savePoster; void saveSession; void flushAll; void createPosterRecord;
  });
});

describe('ver-1 controls', () => {
  const slot = { x: 100, y: 100, w: 400, h: 120 };
  it('size varies by seed, never below 44px, stays inside the slot capacity; ver 0 unchanged', () => {
    const sizes = new Set();
    for (let i = 0; i < 40; i++) {
      const p = layoutButtons(slot, 3, 'row', { version: 1, seed: `seed${i}` });
      expect(p[0].size).toBeGreaterThanOrEqual(V1_MIN_PX);
      expect(p[0].size).toBeLessThanOrEqual(Math.min(120, 400 / 3.6));
      sizes.add(p[0].size);
    }
    expect(sizes.size).toBeGreaterThan(5);
    expect(layoutButtons(slot, 3, 'row', { version: 1, seed: 'a' })).toEqual(layoutButtons(slot, 3, 'row', { version: 1, seed: 'a' }));
    expect(layoutButtons(slot, 3, 'row')).toEqual(layoutButtons(slot, 3, 'row', { version: 0 }));
    expect(layoutButtons({ x: 0, y: 0, w: 60, h: 60 }, 3, 'row', { version: 1, seed: 'x' })[0].size).toBe(V1_MIN_PX);
  });
  it('mute leaves the poster controls when it is global', () => {
    expect(buttonNames(3, 'play', {})).toContain('mute');
    expect(buttonNames(3, 'play', { globalMute: true })).not.toContain('mute');
  });
  it('v1 icons are fill-only primitives; v0 icons unchanged', () => {
    for (const k of Object.keys(GLYPHS)) expect(GLYPHS_V1[k]).toBeTruthy();
    for (const k of Object.keys(GLYPHS_V1)) expect(iconSvg(k, 'solid', '#000', '#fff', 1)).not.toMatch(/stroke-linecap="round"|stroke-width/);
    expect(iconSvg('start', 'solid', '#000', '#fff', 0)).toBe(iconSvg('start', 'solid', '#000', '#fff'));
  });
});

describe('ver-1 button look', () => {
  const pal = { ink: '#1b1b19', accent: '#d4371c', active: ['#2a4bd7', '#f2c230'], paper: '#f4f1e8', background: '#e8e5de' };
  const hexOf = (id) => id;
  it('is deterministic per seed, varies across seeds, and keeps >= 3:1 against the backdrop', () => {
    const styles = new Set(), cols = new Set();
    for (const bg of ['#1a1110', '#f4f1e8', '#d4371c']) {
      for (let i = 0; i < 30; i++) {
        const a = pickV1Look({ palette: pal }, `s${i}`, bg, hexOf, 'solid', '#000');
        expect(a).toEqual(pickV1Look({ palette: pal }, `s${i}`, bg, hexOf, 'solid', '#000'));
        expect(contrastHex(a.fg, bg)).toBeGreaterThanOrEqual(3);
        styles.add(a.style); cols.add(a.fg);
      }
    }
    expect(styles.size).toBeGreaterThanOrEqual(3);
    expect(cols.size).toBeGreaterThan(2);
  });
});

describe('right-click rotate', () => {
  const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/sample-level.json', import.meta.url), 'utf8'));
  function rig(rightClickRotate) {
    globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
    const handlers = {};
    const target = {
      addEventListener: (n, f) => { handlers[n] = f; },
      removeEventListener: () => {},
      setPointerCapture: () => {}, releasePointerCapture: () => {},
    };
    const ls = createLevelState(fixture());
    const events = [];
    const it = attachInteraction({
      target, rightClickRotate,
      toPoster: (x, y) => ({ x, y }), pxToPoster: () => 1,
      getGame: () => ({ levelState: ls, controller: { canEdit: () => true } }),
      view: { showSelection() {}, setCursor() {} },
      isEnabled: () => true, onEvent: (n) => events.push(n),
    });
    const ev = (x, y, extra = {}) => ({ clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 2, preventDefault() { this.prevented = true; }, ...extra });
    return { handlers, ls, events, it, ev };
  }
  it('rotates a rotatable shape around its centre from pointer angle, one undo step', () => {
    const { handlers, ls, events, ev } = rig(true);
    const t0 = ls.get('o4');
    handlers.pointerdown(ev(t0.x + 30, t0.y));
    handlers.pointermove(ev(t0.x, t0.y + 30));
    handlers.pointerup(ev(t0.x, t0.y + 30));
    expect(ls.get('o4').rot).toBeCloseTo(t0.rot + Math.PI / 2, 5);
    expect(ls.undoDepth).toBe(1);
    expect(events).toContain('rotate');
    ls.undo();
    expect(ls.get('o4').rot).toBeCloseTo(t0.rot, 9);
  });
  it('ignores non-rotatable shapes, suppresses the context menu, and is off when disabled', () => {
    const a = rig(true);
    const o1 = a.ls.get('o1');
    a.handlers.pointerdown(a.ev(o1.x, o1.y));
    a.handlers.pointermove(a.ev(o1.x + 50, o1.y + 50));
    a.handlers.pointerup(a.ev(o1.x + 50, o1.y + 50));
    expect(a.ls.undoDepth).toBe(0);
    expect(a.ls.get('o1').x).toBe(o1.x);
    const cm = { preventDefault() { this.p = true; } };
    a.handlers.contextmenu(cm);
    expect(cm.p).toBe(true);
    const b = rig(false);
    const t = b.ls.get('o4');
    b.handlers.pointerdown(b.ev(t.x + 30, t.y));
    b.handlers.pointermove(b.ev(t.x, t.y + 30));
    b.handlers.pointerup(b.ev(t.x, t.y + 30));
    expect(b.ls.undoDepth).toBe(0);
  });
});

describe('prompt panel data', () => {
  it('parses headings/paragraphs and finds a prompt file for every game version', async () => {
    const { parsePromptBlocks, loadPromptText } = await import('../src/ui/promptPanel.js');
    expect(parsePromptBlocks('# T\n\nline a\nline b\n\n\npara 2')).toEqual([
      { kind: 'h', level: 1, text: 'T' }, { kind: 'p', text: 'line a\nline b' }, { kind: 'p', text: 'para 2' }]);
    for (const v of GAME_VERSIONS) expect(((await loadPromptText(v)) || '').length).toBeGreaterThan(100);
    expect(await loadPromptText(99)).toBeNull();
  });
});
