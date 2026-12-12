// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { createLevelState, isRotatable } from '../src/game/levelState.js';
import { createController } from '../src/game/controller.js';
import { createRules } from '../src/game/rulesAdapter.js';
import { buttonNames } from '../src/ui/controls.js';
import { RESET_RESTORES_SHAPES } from '../src/game/config.js';
import * as physics from '../src/physics/world.js';

const rect = (w, h) => ({ type: 'polygon', points: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] });
const obj = (id, colourId, x, y, w, h, role = 'movable') => ({ id, kind: 'shape', role, colourId, shape: rect(w, h), x, y, rot: 0 });

/** @param {number} levelNo @param {any[]} objects */
function level(levelNo, objects, extra = {}) {
  return {
    schema: 2, level: levelNo, poster: { width: 1000, height: 800 }, frame: { x: 50, y: 50, w: 900, h: 700 },
    ball: { x: 500, y: 80, r: 20 }, background: 'paper-white', palette: { background: 'paper-white', ink: '#111', paper: '#fff' },
    controls: {}, objects, ...extra,
  };
}

const overlaps = (ls, id) => ls.constrain && ['a', 'b', 'c', 'd'].filter((o) => o !== id && ls.object(o)).some((o) => {
  const A = ls.get(id), B = ls.get(o);
  if (ls.object(o).colourId !== ls.object(id).colourId) return false;
  const wa = ls.object(id).shape.points[1][0], wb = ls.object(o).shape.points[1][0];
  const ha = ls.object(id).shape.points[2][1], hb = ls.object(o).shape.points[2][1];
  return Math.abs(A.x - B.x) < wa + wb - 0.06 && Math.abs(A.y - B.y) < ha + hb - 0.06;
});

describe('placement rules (same-colour collision, frame, ball start)', () => {
  const mk = () => createLevelState(level(3, [obj('a', 'red', 300, 300, 100, 60), obj('b', 'red', 650, 300, 100, 60), obj('c', 'blue', 300, 500, 100, 60), obj('d', 'red', 800, 600, 100, 60, 'fixed')]));

  it('dragging into a same-colour shape stops at contact', () => {
    const ls = mk();
    ls.begin('move', ['a']);
    const c = ls.constrain('a', 900, 300);
    expect(c.x).toBeCloseTo(550, 1);
    expect(c.y).toBeCloseTo(300, 6);
    ls.setLive('a', c);
    expect(overlaps(ls, 'a')).toBe(false);
  });

  it('keeps sliding along the contact on the free axis', () => {
    const ls = mk();
    ls.begin('move', ['a']);
    ls.setLive('a', ls.constrain('a', 900, 300));
    const c = ls.constrain('a', 900, 340);
    expect(c.x).toBeCloseTo(550, 1);
    expect(c.y).toBeCloseTo(340, 1);
  });

  it('different colours overlap freely', () => {
    const ls = mk();
    ls.begin('move', ['c']);
    const c = ls.constrain('c', 320, 320);
    ls.setLive('c', c);
    expect(c).toEqual({ x: 320, y: 320 });
    ls.setLive('c', ls.constrain('c', 300, 300));
    expect(ls.poseValid('c')).toBe(true);
  });

  it('a fixed shape blocks a movable shape of the same colour', () => {
    const ls = mk();
    ls.begin('a', ['a']);
    const c = ls.constrain('a', 800, 600);
    ls.setLive('a', c);
    expect(c.x <= 700.1 || c.y <= 540.1).toBe(true);
    expect(ls.poseValid('a')).toBe(true);
  });

  it('clamps each axis independently to the frame', () => {
    const ls = mk();
    ls.begin('move', ['c']);
    const c = ls.constrain('c', -500, 5000);
    expect(c.x).toBeCloseTo(50 + 50, 6);
    expect(c.y).toBeCloseTo(750 - 30, 6);
    const edge = ls.constrain('c', 100, 400);
    expect(edge).toEqual({ x: 100, y: 400 });
  });

  it('cannot be dropped over the ball start', () => {
    const ls = mk();
    ls.begin('move', ['c']);
    const c = ls.constrain('c', 500, 80);
    ls.setLive('c', c);
    const dx = Math.max(Math.abs(c.x - 500) - 50, 0), dy = Math.max(Math.abs(c.y - 80) - 30, 0);
    expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(20 - 0.1);
    expect(ls.commit()).toBe(true);
  });

  it('commit reverts an invalid final pose to the last valid one', () => {
    const ls = mk();
    ls.begin('move', ['a']);
    ls.setLive('a', { x: 650, y: 300 });
    expect(ls.commit()).toBe(false);
    expect(ls.get('a').x).toBe(300);
  });

  it('rotation stops short of contact with a same-colour shape', () => {
    const ls = createLevelState(level(3, [obj('a', 'red', 500, 300, 200, 20), obj('b', 'red', 500, 330, 200, 20)]));
    ls.begin('rotate', ['a']);
    const r = ls.constrainRotation('a', Math.PI / 2);
    expect(r.rot).toBeGreaterThan(0.05);
    expect(r.rot).toBeLessThan(0.4);
    ls.setLive('a', r);
    expect(ls.poseValid('a')).toBe(true);
  });

  it('rotation is only allowed from level 3', () => {
    const o = obj('a', 'red', 300, 300, 100, 60);
    expect(isRotatable(level(2, [o]), o)).toBe(false);
    expect(isRotatable(level(3, [o]), o)).toBe(true);
    expect(isRotatable(level(5, [{ ...o, role: 'fixed' }]), { ...o, role: 'fixed' })).toBe(false);
  });

  it('history is recorded from any level, exact, and walks back to the untouched state', () => {
    const ls = createLevelState(level(1, [obj('a', 'red', 300, 300, 100, 60)]));
    const start = ls.snapshot();
    for (let i = 1; i <= 25; i++) { ls.begin('move', ['a']); ls.setLive('a', { x: 300 + i * 7.31, y: 300 + i * 3.17 }); ls.commit(); }
    expect(ls.undoDepth).toBe(25);
    while (ls.canUndo()) ls.undo();
    expect(ls.snapshot()).toEqual(start);
  });
});

describe('Start toggle', () => {
  function fake() {
    return {
      dt: 0.01, provisional: true, kinematic: { speed: 900, omega: 6 },
      buildWorld: (/** @type {any} */ l) => ({ ball: { x: l.ball.x, y: l.ball.y, vx: 0, vy: 0, r: l.ball.r } }),
      createRun(/** @type {any} */ world) {
        return { world, step() { world.ball.y += 1; return { done: false, entered: [], contacts: [] }; }, result: () => ({ outcome: 'timeout', ball: world.ball, steps: 1 }) };
      },
      judge: () => ({ success: false }),
    };
  }

  it('release → reset ball → release, debounced, shapes kept', () => {
    const ls = createLevelState(level(2, [obj('a', 'red', 300, 300, 100, 60)]));
    ls.begin('move', ['a']); ls.setLive('a', { x: 400, y: 320 }); ls.commit();
    const onBallReset = vi.fn();
    const c = createController({ levelState: ls, rules: /** @type {any} */ (fake()), hooks: { onBallReset } });
    expect(RESET_RESTORES_SHAPES).toBe(false);
    expect(c.toggle()).toBe('start');
    expect(c.toggle()).toBe(null);
    c.update(0.1); c.update(0.1);
    expect(c.toggle()).toBe('reset');
    expect(c.state).toBe('ready');
    expect(c.ballPose().y).toBe(80);
    expect(onBallReset).toHaveBeenCalledTimes(1);
    expect(ls.get('a').x).toBe(400);
    expect(c.toggle()).toBe(null);
    c.update(0.1); c.update(0.1);
    expect(c.toggle()).toBe('start');
    expect(c.state).toBe('running');
  });

  it('shapes lock on release before level 26 and stay movable from 26', () => {
    const early = createController({ levelState: createLevelState(level(25, [obj('a', 'red', 300, 300, 100, 60)])), rules: /** @type {any} */ (fake()) });
    const late = createController({ levelState: createLevelState(level(26, [obj('a', 'red', 300, 300, 100, 60)])), rules: /** @type {any} */ (fake()) });
    expect(early.canEdit()).toBe(true);
    early.toggle(); late.toggle();
    expect(early.canEdit()).toBe(false);
    expect(late.canEdit()).toBe(true);
    expect(late.live).toBe(true);
  });
});

describe('controls per level', () => {
  it('level 0 shows Start (+ mute) only; archive from 1; undo from 3; never reset or redo', () => {
    expect(buttonNames(0, 'play')).toEqual(['start', 'mute']);
    expect(buttonNames(1, 'play')).toEqual(['start', 'archive', 'mute']);
    expect(buttonNames(2, 'play')).toEqual(['start', 'archive', 'mute']);
    expect(buttonNames(3, 'play')).toEqual(['start', 'undo', 'archive', 'mute']);
    expect(buttonNames(7, 'replay')).toEqual(['start', 'watch', 'undo', 'archive', 'mute']);
    for (let n = 0; n < 45; n++) expect(buttonNames(n, 'play')).not.toContain('reset');
  });
});

describe('live movement reaches the physics world', () => {
  it('moved shapes become kinematic solids that lift the resting ball', () => {
    const lv = level(26, [obj('a', 'red', 500, 600, 400, 20)], { collisionMode: 'byColour', target: { colourIds: ['green'] }, controls: { liveMovement: true } });
    lv.ball = { x: 500, y: 560, r: 20 };
    const rules = createRules({ physics, judge: null, colour: null });
    const ls = createLevelState(lv);
    const world = rules.buildWorld(lv, ls.snapshot());
    const run = rules.createRun(world);
    for (let i = 0; i < 20; i++) run.step();
    const y0 = world.ball.y;
    for (let i = 1; i <= 90; i++) { rules.syncLive(run, lv, { a: { x: 500, y: 600 - i * 5, rot: 0 } }, 1 / 120); run.step(); }
    expect(world.ball.y).toBeLessThan(y0 - 300);
  });
});
