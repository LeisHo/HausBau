// @ts-check
// Game version 1: ver-0 snapshot, ver-1 collision rules (judge + physics), and ver-1 level properties.
import { describe, it, expect } from 'vitest';
import RECIPES from '../src/data/recipes.json' with { type: 'json' };
import SNAP from './fixtures/v0-snapshot.json' with { type: 'json' };
import { v0Hashes } from './fixtures/v0-snapshot.mjs';
import { generateLevel } from '../src/level/generator.js';
import { classifySet, classifyColour, passableIds, simulateLevel, objectPolygon } from '../src/rules/judge.js';
import { createLevelState } from '../src/game/levelState.js';
import { v1StaticChecks, V1_ROLL } from '../src/level/validatorV1.js';
import { shapeKind, V1_MAX_ASPECT, shapeDims } from '../src/level/generatorV1.js';
import { splitPositions, pickV1Look } from '../src/ui/controls.js';
import { contrastHex } from '../src/render/colourUtil.js';
import { getColour } from '../src/colour/colourIndex.js';

const [A, B, T] = RECIPES.pairs[0];
const BG = 'paper-white';
const rect = (w, h) => ({ type: 'polygon', points: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] });
const obj = (id, colourId, w, h, x, y) => ({ id, kind: 'shape', colourId, shape: rect(w, h), x, y, rot: 0, role: 'movable' });

/** A ball above one wide shelf of colour `c`; the target is T. */
function shelfLevel(version, c, mode = 'byColour') {
  return {
    schema: 2, version, level: mode === 'allSolid' ? 2 : 6, collisionMode: mode, background: BG, poster: { width: 600, height: 400 },
    frame: { x: 0, y: 0, w: 600, h: 400 }, ball: { x: 300, y: 40, r: 20 },
    target: { kind: 'colour', colourIds: [T] },
    objects: [obj('shelf', c, 400, 30, 300, 200)],
  };
}
const ballEndY = (lv) => {
  const sim = simulateLevel(lv, { record: true });
  return /** @type {number[][]} */ (sim.result.trajectory).at(-1)[1];
};

describe('ver 0 is unchanged', () => {
  it('ver-0 levels hash exactly as at tag deliverable-v0', () => {
    expect(v0Hashes()).toEqual(SNAP);
  }, 120000);
});

describe('ver 1 rule: the ball collides with every object unless its area shows the target colour', () => {
  it('a background-coloured shape is solid in ver 1 (it was passable in ver 0)', () => {
    expect(classifySet(shelfLevel(1, BG), [BG])).toBe('solid');
    expect(classifySet(shelfLevel(0, BG), [BG])).toBe('passable');
    expect(classifyColour(shelfLevel(1, BG), { colourId: BG })).toBe('solid');
    expect(passableIds(shelfLevel(1, BG))).not.toContain(BG);
  });
  it('a target-coloured area (shape or overlap mix) is passable; an ingredient is solid', () => {
    const lv = shelfLevel(1, A);
    expect(classifySet(lv, [T])).toBe('passable');
    expect(classifySet(lv, [A, B])).toBe('passable');
    expect(classifySet(lv, [A])).toBe('solid');
  });
  it('allSolid levels (0-4): every shape is solid, whatever its colour', () => {
    for (const c of [A, BG, T]) expect(classifySet(shelfLevel(1, c, 'allSolid'), [c])).toBe('solid');
    expect(passableIds(shelfLevel(1, A, 'allSolid'))).toEqual([]);
  });
  it('physics: the ball lands on a background-coloured shelf in ver 1 and falls through it in ver 0', () => {
    expect(ballEndY(shelfLevel(1, BG))).toBeLessThan(200);
    expect(ballEndY(shelfLevel(0, BG))).toBeGreaterThan(200);
    expect(ballEndY(shelfLevel(1, T))).toBeGreaterThan(200);
    expect(ballEndY(shelfLevel(1, T, 'allSolid'))).toBeLessThan(200);
  });
});

describe('ver 1 rule: same colours collide, different colours pass through each other', () => {
  const lv = {
    ...shelfLevel(1, A),
    objects: [obj('a1', A, 40, 40, 100, 300), obj('a2', A, 40, 40, 300, 300), obj('b1', B, 40, 40, 200, 300)],
  };
  it('dragging A across B passes; dragging A into A stops at contact', () => {
    const st = createLevelState(lv);
    const pass = st.constrain('a1', 200, 300);
    expect(pass.x).toBeCloseTo(200, 0);
    const stop = st.constrain('a1', 300, 300);
    expect(stop.x).toBeLessThan(261);
  });
});

describe('ver 1 button colour vs every backdrop', () => {
  it('the colour clears 3:1 against each backdrop behind the buttons', () => {
    const hex = { ink: '#111111', paper: '#f6f4ef', acc: '#d11a2a', bgc: '#f6f4ef' };
    const level = { palette: { ink: 'ink', paper: 'paper', accent: 'acc', background: 'bgc', active: [] } };
    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      const backs = ['#f6f4ef', '#e8d9b0'];
      const { fg } = pickV1Look(level, seed, backs, (id) => hex[id], 'solid', '#111111');
      for (const k of backs) expect(contrastHex(fg, k)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('ver 1 controls split', () => {
  it('maps each group into px and keeps one button size', () => {
    const c = { slot: { x: 100, y: 0, w: 50, h: 20 }, split: [
      { slot: { x: 100, y: 0, w: 20, h: 20 }, orientation: 'row', from: 0, count: 1 },
      { slot: { x: 0, y: 300, w: 20, h: 50 }, orientation: 'column', from: 1, count: 2 }] };
    const pos = splitPositions(c, { x: 200, y: 0, w: 100, h: 40 }, 3, { version: 1, seed: 'ab' }, 2000, 2000);
    expect(pos?.length).toBe(3);
    expect(new Set(pos?.map((p) => p.size)).size).toBe(1);
    expect(pos?.[0].size).toBeGreaterThanOrEqual(44);
    expect(pos?.[1].y).toBeGreaterThan(500);
  });
});

describe('ver 1 levels', () => {
  const SEED = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const SAMPLE = [0, 1, 3, 5, 9, 17, 21, 26];
  /** @type {any[]} */
  const levels = [];
  it('a sample of levels 0-40 generate and validate, with the roll metric met', () => {
    for (const n of SAMPLE) {
      const d = generateLevel(SEED, n, { version: 1 });
      expect(d.version).toBe(1);
      expect(d.validation.ok, `L${n}`).toBe(true);
      const roll = d.validation.checks.roll;
      expect(roll.contactTime, `L${n} roll`).toBeGreaterThanOrEqual(V1_ROLL.minContactTime);
      expect(roll.travel, `L${n} roll`).toBeGreaterThanOrEqual(V1_ROLL.minTravelR * d.ball.r);
      levels.push(d);
    }
  }, 300000);
  it('no start overlaps, no over-long movable piece, low-contrast text clear, swatch gap kept', () => {
    for (const d of levels) {
      expect(v1StaticChecks(d), `L${d.level}`).toBe(null);
      for (const o of d.objects.filter((x) => x.role === 'movable' && !(d.requirements.longOk || []).includes(x.id))) {
        const s = shapeDims(o.shape);
        expect(s.length / s.width).toBeLessThanOrEqual(V1_MAX_ASPECT + 1e-6);
      }
    }
  });
  it('button colour reaches 3:1 against every backdrop behind the buttons', () => {
    for (const d of levels) {
      const backs = d.controls.backdrops;
      expect(backs?.length, `L${d.level}`).toBeGreaterThan(0);
      const { fg } = pickV1Look(d, String(d.seed), backs, (id) => getColour(id).hex, 'solid', '#111111');
      const worst = Math.min(...backs.map((k) => contrastHex(fg, k)));
      expect(worst, `L${d.level}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('uses several shape types and non-axis rotations', () => {
    const kinds = new Set(), rots = [];
    for (const d of levels) for (const o of d.objects) { kinds.add(shapeKind(o.shape)); rots.push(o.rot); }
    expect(kinds.size).toBeGreaterThanOrEqual(4);
    const offAxis = rots.filter((r) => { const m = Math.abs(((r % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2)); return m > 0.05 && m < Math.PI / 2 - 0.05; });
    expect(offAxis.length).toBeGreaterThan(10);
  });
  it('objects are convex polygons or circles', () => {
    for (const d of levels) for (const o of d.objects) {
      if (o.shape.type === 'circle') continue;
      const p = objectPolygon(o);
      let sign = 0;
      for (let i = 0; i < p.length; i++) {
        const [a, b, c] = [p[i], p[(i + 1) % p.length], p[(i + 2) % p.length]];
        const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
        if (Math.abs(cr) < 1e-6) continue;
        if (!sign) sign = Math.sign(cr); else expect(Math.sign(cr), `L${d.level} ${o.id}`).toBe(sign);
      }
    }
  });
});
