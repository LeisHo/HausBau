// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createLevelState, projectOntoRail, frameOf } from '../src/game/levelState.js';
import { createController } from '../src/game/controller.js';
import { createRules, createLiveRun } from '../src/game/rulesAdapter.js';
import { hitTest, createTapCycler, isSelectable, zOrder } from '../src/game/interaction.js';
import { archiveColumns, archiveLayout, gridView } from '../src/render/archive.js';
import { colourRegions, computeArrangement } from '../src/render/regions.js';
import { layoutButtons } from '../src/ui/controls.js';
import { fitBlock, wrapLines } from '../src/render/textCanvas.js';
import * as physics from '../src/physics/world.js';
import * as colourIndex from '../src/colour/colourIndex.js';
import * as mixing from '../src/colour/mixing.js';

const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/sample-level.json', import.meta.url), 'utf8'));

describe('levelState', () => {
  it('undo restores the exact prior transforms, one entry per action', () => {
    const ls = createLevelState(fixture());
    const start = ls.snapshot();
    ls.begin('move', ['o1']); ls.setLive('o1', { x: 500.123, y: 222.456 }); ls.setLive('o1', { x: 512.5, y: 230.25 }); ls.commit();
    ls.begin('rotate', ['o4']); ls.setLive('o4', { rot: 1.2345 }); ls.commit();
    expect(ls.undoDepth).toBe(2);
    const afterMove = ls.snapshot();
    expect(afterMove.o1.x).toBeCloseTo(512.5, 9);
    ls.undo();
    expect(ls.snapshot().o4.rot).toBe(start.o4.rot);
    expect(ls.snapshot().o1).toEqual(afterMove.o1);
    ls.undo();
    expect(ls.snapshot()).toEqual(start);
    expect(ls.canUndo()).toBe(false);
  });

  it('a no-change action is not recorded and reset returns the generated start state', () => {
    const ls = createLevelState(fixture());
    const start = ls.snapshot();
    ls.begin('move', ['o1']); ls.commit();
    expect(ls.undoDepth).toBe(0);
    ls.begin('move', ['o1']); ls.setLive('o1', { x: 700, y: 300 }); ls.commit();
    ls.reset();
    expect(ls.snapshot()).toEqual(start);
    expect(ls.isPristine()).toBe(true);
  });

  it('serialise/deserialise round-trips transforms and history', () => {
    const lv = fixture();
    const a = createLevelState(lv);
    a.begin('move', ['o1']); a.setLive('o1', { x: 640, y: 333 }); a.commit();
    const b = createLevelState(lv, JSON.parse(JSON.stringify(a.serialise())));
    expect(b.snapshot()).toEqual(a.snapshot());
    b.undo();
    expect(b.snapshot()).toEqual(createLevelState(lv).snapshot());
  });

  it('constrains rail objects to their rail and others to the playable frame', () => {
    const lv = fixture();
    const ls = createLevelState(lv);
    const railed = ls.constrain('o5', 999, 999);
    expect(railed.y).toBe(lv.objects.find((o) => o.id === 'o5').y);
    expect(railed.x).toBeLessThanOrEqual(220 + 120 + 1e-9);
    const f = frameOf(lv);
    const free = ls.constrain('o1', -500, 5000);
    expect(free.x - 165).toBeGreaterThanOrEqual(f.x - 1e-9);
    expect(free.y + 30).toBeLessThanOrEqual(f.y + f.h + 1e-9);
  });

  it('projectOntoRail clamps the rail parameter', () => {
    const p = projectOntoRail({ ax: 1, ay: 0, min: -10, max: 20 }, { x: 100, y: 50 }, 500, 80);
    expect(p).toEqual({ x: 120, y: 50, t: 20 });
  });
});

/** Fake rules: the run finishes after `steps` fixed steps; the outcome is the configured judgement. */
function fakeRules(steps, success) {
  return {
    dt: 0.01,
    provisional: true,
    buildWorld: (level) => ({ ball: { x: level.ball.x, y: level.ball.y, vx: 0, vy: 0, r: level.ball.r } }),
    createRun(world) {
      let n = 0;
      return {
        world,
        step() { n++; world.ball.y += 1; return { done: n >= steps, entered: n === 2 ? ['o3'] : [], contacts: [] }; },
        result: () => ({ outcome: 'rest', ball: world.ball, steps: n }),
      };
    },
    judge: () => ({ success }),
  };
}

describe('controller', () => {
  it('runs ready → running → success → holding → advancing, ignoring a double start', () => {
    const ls = createLevelState(fixture());
    const states = [];
    const onAdvance = vi.fn();
    const onEntered = vi.fn();
    const c = createController({ levelState: ls, rules: /** @type {any} */ (fakeRules(5, true)), holdMs: 2000, hooks: { onState: (s) => states.push(s), onAdvance, onEntered } });
    expect(c.start()).toBe(true);
    expect(c.start()).toBe(false);
    expect(ls.runs).toBe(1);
    c.update(0.1);
    expect(states).toEqual(['running', 'success', 'holding']);
    expect(onEntered).toHaveBeenCalledWith(['o3']);
    c.update(0.1); c.update(0.1);
    expect(c.state).toBe('holding');
    for (let i = 0; i < 20; i++) c.update(0.1);
    expect(c.state).toBe('advancing');
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it('fails back to ready and keeps the arrangement', () => {
    const ls = createLevelState(fixture());
    ls.begin('move', ['o1']); ls.setLive('o1', { x: 700, y: 300 }); ls.commit();
    const c = createController({ levelState: ls, rules: /** @type {any} */ (fakeRules(3, false)), failMs: 500 });
    c.start();
    c.update(0.1);
    expect(c.state).toBe('failed');
    for (let i = 0; i < 6; i++) c.update(0.1);
    expect(c.state).toBe('ready');
    expect(ls.snapshot().o1.x).toBe(700);
  });

  it('undo and reset during a run abort it first; pause freezes simulation', () => {
    const ls = createLevelState(fixture());
    ls.begin('move', ['o1']); ls.setLive('o1', { x: 700, y: 300 }); ls.commit();
    const c = createController({ levelState: ls, rules: /** @type {any} */ (fakeRules(1000, true)) });
    c.start();
    c.pause();
    c.update(0.1);
    expect(c.ballPose().y).toBe(ls.level.ball.y);
    c.resume();
    c.update(0.05);
    expect(c.ballPose().y).toBeGreaterThan(ls.level.ball.y);
    expect(c.undo()).toBe(true);
    expect(c.state).toBe('ready');
    expect(ls.snapshot().o1.x).toBe(ls.level.objects[0].x);
    c.start();
    expect(c.reset()).toBe(true);
    expect(c.state).toBe('ready');
    expect(c.ballPose().y).toBe(ls.level.ball.y);
  });

  it('replay mode returns to ready after the hold instead of advancing', () => {
    const ls = createLevelState(fixture());
    const onAdvance = vi.fn();
    const c = createController({ levelState: ls, rules: /** @type {any} */ (fakeRules(2, true)), replay: true, holdMs: 300, hooks: { onAdvance } });
    expect(c.watch({ o1: { x: 900, y: 200, rot: 0 } })).toBe(true);
    expect(ls.snapshot().o1.x).toBe(900);
    c.update(0.1);
    for (let i = 0; i < 5; i++) c.update(0.1);
    expect(c.state).toBe('ready');
    expect(onAdvance).not.toHaveBeenCalled();
  });
});

describe('rulesAdapter (provisional seams)', () => {
  const rules = createRules({ physics, judge: null, colour: { ...colourIndex, ...mixing } });

  it('live run ends exactly like physics.runToRest on the same world', () => {
    const lv = fixture();
    const a = rules.buildWorld(lv, createLevelState(lv).snapshot());
    const b = rules.buildWorld(lv, createLevelState(lv).snapshot());
    const live = createLiveRun(physics, a);
    let n = 0;
    while (!live.step().done) n++;
    const batch = physics.runToRest(b);
    expect(a.ball.x).toBeCloseTo(b.ball.x, 9);
    expect(a.ball.y).toBeCloseTo(b.ball.y, 9);
    expect(n + 1).toBe(batch.steps ?? n + 1);
  });

  it('classifies background/target colours as passable, others solid', () => {
    const lv = fixture();
    expect(rules.classify(lv, { colourId: 'mustard', hex: '' })).toBe('passable');
    expect(rules.classify(lv, { colourId: 'paper-white', hex: '' })).toBe('passable');
    expect(rules.classify(lv, { colourId: 'red', hex: '' })).toBe('solid');
  });
});

describe('interaction (pure)', () => {
  it('hit-tests topmost first and only selects interactive objects', () => {
    const lv = fixture();
    const t = createLevelState(lv).snapshot();
    expect(zOrder(lv).map((o) => o.id)).toEqual(lv.objects.map((o) => o.id));
    expect(lv.objects.filter(isSelectable).map((o) => o.id)).toEqual(['o1', 'o4', 'o5']);
    expect(hitTest(lv, t, 370, 300)).toEqual(['o1']);
    expect(hitTest(lv, t, 640, 610)).toEqual([]);
    expect(hitTest(lv, t, 50, 50)).toEqual([]);
  });

  it('repeated taps at the same point cycle the stack; a different stack restarts', () => {
    const c = createTapCycler(5);
    expect(c.tap(10, 10, ['a', 'b', 'c'])).toBe('a');
    expect(c.tap(12, 11, ['a', 'b', 'c'])).toBe('b');
    expect(c.tap(10, 10, ['a', 'b', 'c'])).toBe('c');
    expect(c.tap(10, 10, ['a', 'b', 'c'])).toBe('a');
    expect(c.tap(40, 40, ['a', 'b', 'c'])).toBe('a');
    expect(c.tap(40, 40, ['b', 'c'])).toBe('b');
    expect(c.tap(40, 40, [])).toBe(null);
  });
});

describe('archive grid', () => {
  it('column counts follow device class caps', () => {
    expect(archiveColumns(390, 844, 0.7).cols).toBeGreaterThanOrEqual(4);
    expect(archiveColumns(390, 844, 0.7).cols).toBeLessThanOrEqual(5);
    const tab = archiveColumns(820, 1180, 0.7);
    expect(tab.device).toBe('tablet');
    expect(tab.cols).toBeLessThanOrEqual(6);
    expect(archiveColumns(2560, 1440, 1.41).cols).toBeLessThanOrEqual(8);
  });

  it('places posters left-to-right then top-to-bottom and maps points back', () => {
    const L = archiveLayout({ posterW: 100, posterH: 140, cols: 3, gapFrac: 0.1 });
    expect(L.cellOf(0)).toMatchObject({ col: 0, row: 0, x: 0, y: -0 });
    expect(L.cellOf(4)).toMatchObject({ col: 1, row: 1 });
    const c = L.centreOf(4);
    expect(L.indexAt(c.x, c.y, 7)).toBe(4);
    expect(L.indexAt(c.x, c.y, 4)).toBe(-1);
    expect(L.indexAt(105, -20, 7)).toBe(-1);
    const g = gridView(L, 7, 0.5);
    expect(g.yMin).toBeLessThanOrEqual(g.yMax);
    expect(g.x).toBeCloseTo(L.gridWidth() / 2, 9);
  });
});

describe('regions', () => {
  it('arranges overlaps and asks for one colour per covering set', () => {
    const sq = (id, x, y) => ({ id, polygon: /** @type {[number,number][]} */ ([[x, y], [x + 10, y], [x + 10, y + 10], [x, y + 10]]) });
    const regions = computeArrangement([sq('a', 0, 0), sq('b', 5, 0)]);
    const sets = regions.map((r) => [...r.ids].sort().join('+')).sort();
    expect(sets).toEqual(['a', 'a+b', 'b']);
    const regionColour = vi.fn((shapes) => ({ hex: shapes.length > 1 ? '#00ff00' : '#ff0000', colourId: null }));
    const byId = new Map([['a', {}], ['b', {}]]);
    const out = colourRegions(regions, byId, regionColour);
    expect(regionColour).toHaveBeenCalledTimes(3);
    expect(out.find((r) => r.ids.length === 2)?.hex).toBe('#00ff00');
  });
});

describe('controls + text layout', () => {
  it('buttons respect the 32px minimum and stay centred in the slot', () => {
    const b = layoutButtons({ x: 0, y: 0, w: 120, h: 30 }, 5, 'row');
    expect(b.every((x) => x.size >= 32)).toBe(true);
    const mid = (b[0].x + b[4].x + b[4].size) / 2;
    expect(mid).toBeCloseTo(60, 0);
  });

  it('wraps by word, by character for CJK, and shrinks to fit', () => {
    const m = (s) => s.length;
    expect(wrapLines('aa bb cc', 5, m, 3)).toEqual(['aa bb', 'cc']);
    expect(wrapLines('日本語の文字', 3, m, 2)).toEqual(['日本語', 'の文字']);
    expect(wrapLines('aa bb cc', 2, m, 2)).toBe(null);
    const f = fitBlock({ text: 'HELLO', size: 100, lineHeight: 1, maxLines: 1, box: { w: 300, h: 100 }, rotation: 0 }, (s, size) => s.length * size * 0.6);
    expect(f.size * 5 * 0.6).toBeLessThanOrEqual(300 + 1e-6);
    expect(f.size).toBeGreaterThan(90);
  });
});
