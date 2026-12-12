// @ts-check
// Judge (collision-by-colour, overlap regions, win rule, headless simulation).
import { describe, it, expect } from 'vitest';
import RECIPES from '../src/data/recipes.json' with { type: 'json' };
import {
  regionColour, classifyColour, classifySet, solidInputs, judgeRun, simulateLevel, channelExists, buildWorldForLevel, MATCH_DELTA_E,
} from '../src/rules/judge.js';
import { SNAP_DELTA_E } from '../src/colour/mixing.js';

const [A, B, T] = RECIPES.pairs[0];
const rect = (w, h) => ({ type: 'polygon', points: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] });
const obj = (id, colourId, w, h, x, y, rot = 0) => ({ id, kind: 'shape', colourId, shape: rect(w, h), x, y, rot, role: 'movable' });

/** Minimal byColour level: a full-width field of A under the ball; bar B elsewhere. */
function makeLevel(extra = {}) {
  return {
    schema: 2, level: 6, collisionMode: 'byColour', background: 'paper-white', poster: { width: 600, height: 400 },
    frame: { x: 0, y: 0, w: 600, h: 400 }, ball: { x: 300, y: 40, r: 20 },
    target: { kind: 'colour', colourIds: [T] },
    objects: [obj('field', A, 600, 340, 300, 230), obj('bar', B, 70, 340, 100, 230)],
    ...extra,
  };
}

describe('colour rules', () => {
  it('a region shows the mix of its distinct colour set (A+A+B = A+B)', () => {
    const two = regionColour([{ colourId: A }, { colourId: B }]);
    const three = regionColour([{ colourId: A }, { colourId: A }, { colourId: B }]);
    expect(two?.colourId).toBe(T);
    expect(three?.hex).toBe(two?.hex);
  });
  it('background and target are passable, ingredients solid; one tolerance constant', () => {
    const lv = makeLevel();
    expect(MATCH_DELTA_E).toBe(SNAP_DELTA_E);
    expect(classifyColour(lv, { colourId: 'paper-white' })).toBe('passable');
    expect(classifyColour(lv, { colourId: T })).toBe('passable');
    expect(classifyColour(lv, { colourId: A })).toBe('solid');
    expect(classifySet(lv, [A, B])).toBe('passable');
    expect(classifySet(lv, [A])).toBe('solid');
  });
  it('allSolid levels treat every non-background colour as solid', () => {
    const lv = makeLevel({ collisionMode: 'allSolid' });
    expect(classifyColour(lv, { colourId: T })).toBe('solid');
    expect(classifySet(lv, [A, B])).toBe('solid');
  });
});

describe('world and win rule', () => {
  it('overlapping the right colours removes the obstruction', () => {
    const lv = makeLevel();
    const solved = { bar: { x: 300, y: 230, rot: 0 } };
    const a = solidInputs(lv, solved), b = solidInputs(lv, solved);
    expect(a.map((q) => q.id)).toEqual(b.map((q) => q.id));
    expect(a[0].kind).toBe('region');
    const inside = (pt) => a.some((q) => q.polygons.some((poly) => {
      let c = false;
      const ring = poly[0];
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
      }
      return c;
    }));
    expect(inside([300, 230])).toBe(false);
    expect(inside([500, 230])).toBe(true);
  });
  it('simulateLevel: blocked start fails, mixed path wins; judgeRun needs rest on the destination edge', () => {
    const lv = makeLevel();
    const blocked = simulateLevel(lv);
    expect(blocked.success).toBe(false);
    expect(blocked.judgement.reason).toBe('stuck');
    const solved = simulateLevel(lv, { transforms: { bar: { x: 300, y: 230, rot: 0 } } });
    expect(solved.success).toBe(true);
    expect(judgeRun(lv, { outcome: 'timeout', ball: { x: 0, y: 400 } }).success).toBe(false);
    expect(judgeRun(lv, { outcome: 'rest', ball: { x: 0, y: 380 } }).success).toBe(true);
  });
  it('contact slivers in an overlap cluster are not solid', () => {
    const lv = makeLevel();
    const t = { bar: { x: 303, y: 230 - 0.05, rot: 0 } };
    expect(simulateLevel(lv, { transforms: t }).success).toBe(true);
  });
  it('channel oracle agrees with physics on the simple cases', () => {
    const lv = makeLevel();
    expect(channelExists(lv, {}, { exclude: ['bar'] })).toBe(false);
    expect(channelExists(lv, { bar: { x: 300, y: 230, rot: 0 } })).toBe(true);
    expect(channelExists(lv, {}, { exclude: ['field'] })).toBe(true);
  });
  it('timed actions move a solid during the run (kinematic sync)', () => {
    const lv = makeLevel();
    const r = simulateLevel(lv, { actions: [{ objectId: 'bar', t: 0.3, duration: 0.4, to: { x: 300, y: 230, rot: 0 } }] });
    expect(r.success).toBe(true);
    const w = buildWorldForLevel(lv, {});
    expect(Array.isArray(w.solidInputs)).toBe(true);
  });
});
