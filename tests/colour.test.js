// @ts-check
import { describe, test, expect } from 'vitest';
import {
  hexToRgb, rgbToHex, rgbToCmyk, rgbToHsl, rgbToHsv, rgbToLab, labToRgb, deltaE2000,
  contrastRatio, relativeLuminance, rgbToOklch,
} from '../src/colour/colourMath.js';
import { allColours, getColour, nearestColour, colourName, colourCode, INDEX_META } from '../src/colour/colourIndex.js';
import {
  mixIds, differenceRgb, resolveColour, findRecipes, mixingTable, BLANK, BLANK_ID, SNAP_DELTA_E,
} from '../src/colour/mixing.js';
import {
  generatePalette, evaluatePalette, scorePalette, recipeCandidates, checkRecipe, STRATEGY_IDS,
  HIGHLY_DISTINCT_DELTA_E, MIN_PAIR_DELTA_E, largestDistinctSet,
} from '../src/colour/palette.js';
import { createRng } from '../src/core/rng.js';
import { hueFamilyOf, temperatureOf, weightOf, autoTags, nearPairs, NEAR_DUPLICATE_DELTA_E, ALLOWED_NEAR_PAIRS, LANGS } from '../scripts/build-colours.js';

const COLOURS = allColours();
const r1 = (v) => Math.round(v * 10) / 10 + 0;
const r2 = (v) => Math.round(v * 100) / 100 + 0;
const r3 = (v) => Math.round(v * 1000) / 1000 + 0;

// Sharma, Wu & Dalal (2005) CIEDE2000 test data: L1 a1 b1 L2 a2 b2 ΔE00.
const SHARMA = [
  [50, 2.6772, -79.7751, 50, 0, -82.7485, 2.0425], [50, 3.1571, -77.2803, 50, 0, -82.7485, 2.8615],
  [50, 2.8361, -74.02, 50, 0, -82.7485, 3.4412], [50, -1.3802, -84.2814, 50, 0, -82.7485, 1.0],
  [50, -1.1848, -84.8006, 50, 0, -82.7485, 1.0], [50, -0.9009, -85.5211, 50, 0, -82.7485, 1.0],
  [50, 0, 0, 50, -1, 2, 2.3669], [50, -1, 2, 50, 0, 0, 2.3669],
  [50, 2.49, -0.001, 50, -2.49, 0.0009, 7.1792], [50, 2.49, -0.001, 50, -2.49, 0.001, 7.1792],
  [50, 2.49, -0.001, 50, -2.49, 0.0011, 7.2195], [50, 2.49, -0.001, 50, -2.49, 0.0012, 7.2195],
  [50, -0.001, 2.49, 50, 0.0009, -2.49, 4.8045], [50, -0.001, 2.49, 50, 0.001, -2.49, 4.8045],
  [50, -0.001, 2.49, 50, 0.0011, -2.49, 4.7461], [50, 2.5, 0, 50, 0, -2.5, 4.3065],
  [50, 2.5, 0, 73, 25, -18, 27.1492], [50, 2.5, 0, 61, -5, 29, 22.8977],
  [50, 2.5, 0, 56, -27, -3, 31.903], [50, 2.5, 0, 58, 24, 15, 19.4535],
  [50, 2.5, 0, 50, 3.1736, 0.5854, 1.0], [50, 2.5, 0, 50, 3.2972, 0, 1.0],
  [50, 2.5, 0, 50, 1.8634, 0.5757, 1.0], [50, 2.5, 0, 50, 3.2592, 0.335, 1.0],
  [60.2574, -34.0099, 36.2677, 60.4626, -34.1751, 39.4387, 1.2644],
  [63.0109, -31.0961, -5.8663, 62.8187, -29.7946, -4.0864, 1.263],
  [61.2901, 3.7196, -5.3901, 61.4292, 2.248, -4.962, 1.8731],
  [35.0831, -44.1164, 3.7933, 35.0232, -40.0716, 1.5901, 1.8645],
  [22.7233, 20.0904, -46.694, 23.0331, 14.973, -42.5619, 2.0373],
  [36.4612, 47.858, 18.3852, 36.2715, 50.5065, 21.2231, 1.4146],
  [90.8027, -2.0831, 1.441, 91.1528, -1.6435, 0.0447, 1.4441],
  [90.9257, -0.5406, -0.9208, 88.6381, -0.8985, -0.7239, 1.5381],
  [6.7747, -0.2908, -2.4247, 5.8714, -0.0985, -2.2286, 0.6377],
  [2.0776, 0.0795, -1.135, 0.9033, -0.0636, -0.5514, 0.9082],
];

describe('colourMath', () => {
  test('ΔE2000 matches all 34 Sharma et al. test pairs', () => {
    for (const t of SHARMA) {
      expect(deltaE2000(t.slice(0, 3), t.slice(3, 6))).toBeCloseTo(t[6], 4);
      expect(deltaE2000(t.slice(3, 6), t.slice(0, 3))).toBeCloseTo(t[6], 4);
    }
  });
  test('hex/rgb round trip and CMYK of the brief example', () => {
    expect(hexToRgb('#FA8072')).toEqual([250, 128, 114]);
    expect(rgbToHex([250, 128, 114])).toBe('#FA8072');
    expect(rgbToCmyk([250, 128, 114])).toEqual([0, 49, 54, 2]);
    expect(rgbToCmyk([0, 0, 0])).toEqual([0, 0, 0, 100]);
  });
  test('Lab round trip and reference values', () => {
    const lab = rgbToLab([255, 255, 255]);
    expect(lab[0]).toBeCloseTo(100, 2);
    expect(Math.abs(lab[1])).toBeLessThan(0.01);
    for (const c of COLOURS.slice(0, 60)) expect(labToRgb(rgbToLab(c.rgb))).toEqual(c.rgb);
  });
  test('HSL/HSV and WCAG', () => {
    expect(rgbToHsl([255, 0, 0])).toEqual([0, 100, 50]);
    expect(rgbToHsv([0, 0, 255])).toEqual([240, 100, 100]);
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 6);
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 9);
  });
});

describe('colour index', () => {
  test('size near 250 and ids unique', () => {
    expect(COLOURS.length).toBeGreaterThanOrEqual(230);
    expect(COLOURS.length).toBeLessThanOrEqual(270);
    expect(new Set(COLOURS.map((c) => c.id)).size).toBe(COLOURS.length);
    expect(INDEX_META.count).toBe(COLOURS.length);
  });
  test('hex valid, rgb agrees with hex', () => {
    for (const c of COLOURS) {
      expect(c.hex).toMatch(/^#[0-9A-F]{6}$/);
      expect(c.rgb).toEqual(hexToRgb(c.hex));
      expect(rgbToHex(c.rgb)).toBe(c.hex);
    }
  });
  test('derived fields recompute exactly', () => {
    for (const c of COLOURS) {
      expect(c.cmyk).toEqual(rgbToCmyk(c.rgb));
      expect(c.hsl).toEqual(rgbToHsl(c.rgb).map(r1));
      expect(c.hsv).toEqual(rgbToHsv(c.rgb).map(r1));
      expect(c.lab).toEqual(rgbToLab(c.rgb).map(r2));
      const ok = rgbToOklch(c.rgb);
      expect(c.oklch).toEqual([r3(ok[0]), r3(ok[1]), r1(ok[2])]);
      expect(c.hueFamily).toBe(hueFamilyOf(ok));
      expect(c.temperature).toBe(temperatureOf(c.hueFamily, ok));
      expect(c.weight).toBe(r3(weightOf(ok)));
      expect(c.luminance).toBe(Math.round(relativeLuminance(c.rgb) * 10000) / 10000);
      for (const t of autoTags(c.hueFamily, ok)) expect(c.tags).toContain(t);
    }
  });
  test('every colour has all six names, non-empty, unique per language', () => {
    for (const lang of LANGS) {
      const seen = new Set();
      for (const c of COLOURS) {
        const n = /** @type {any} */ (c.name)[lang];
        expect(typeof n).toBe('string');
        expect(n.trim().length).toBeGreaterThan(0);
        expect(seen.has(n.toLowerCase())).toBe(false);
        seen.add(n.toLowerCase());
        expect(colourName(c.id, lang)).toBe(n);
      }
    }
  });
  test('no unintended near-duplicates', () => {
    const allowed = new Set(ALLOWED_NEAR_PAIRS.map(([a, b]) => [a, b].sort().join('|')));
    const dups = nearPairs(COLOURS, NEAR_DUPLICATE_DELTA_E).filter((p) => !allowed.has([p.a, p.b].sort().join('|')));
    expect(dups).toEqual([]);
  });
  test('covers what poster palettes need', () => {
    const count = (pred) => COLOURS.filter(pred).length;
    expect(count((c) => c.tags.includes('paper'))).toBeGreaterThanOrEqual(12);
    expect(count((c) => c.tags.includes('ink'))).toBeGreaterThanOrEqual(6);
    for (const t of ['earthy', 'pastel', 'dusty', 'industrial', 'electric', 'vivid', 'muted'])
      expect(count((c) => c.tags.includes(t))).toBeGreaterThanOrEqual(8);
    for (const f of ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'violet', 'magenta', 'pink', 'brown', 'neutral'])
      expect(count((c) => c.hueFamily === f)).toBeGreaterThanOrEqual(5);
  });
  test('lookup helpers', () => {
    expect(() => getColour('no-such-colour')).toThrow();
    expect(nearestColour([250, 128, 114])).toEqual({ id: 'salmon', deltaE: 0 });
    expect(nearestColour([250, 128, 114], { maxDeltaE: 1 })?.id).toBe('salmon');
    expect(colourCode('salmon', 'rgb')).toBe('250, 128, 114');
    expect(colourCode('salmon', 'cmyk')).toBe('0, 49, 54, 2');
    expect(colourCode('salmon', 'hex')).toBe('#FA8072');
  });
});

describe('mixing', () => {
  const ids = ['vermilion', 'ultramarine', 'yellow', 'teal', 'white'];
  test('A+A = A, single colour returns itself exactly', () => {
    for (const id of ids) {
      expect(mixIds([id, id]).rgb).toEqual(getColour(id).rgb);
      expect(mixIds([id]).snappedId).toBe(id);
    }
  });
  test('A+A+B = A+B and order independence over permutations', () => {
    const a = mixIds(['vermilion', 'vermilion', 'ultramarine']);
    expect(a).toBe(mixIds(['ultramarine', 'vermilion']));
    const perms = [['vermilion', 'yellow', 'teal'], ['teal', 'vermilion', 'yellow'], ['yellow', 'teal', 'vermilion'],
      ['teal', 'yellow', 'vermilion'], ['vermilion', 'teal', 'yellow', 'teal'], ['yellow', 'vermilion', 'teal']];
    const ref = mixIds(perms[0]).rgb;
    for (const p of perms) expect(mixIds(p).rgb).toEqual(ref);
  });
  test('deterministic and a real subtractive-style result', () => {
    const g = mixIds(['yellow', 'blue']);
    expect(g.rgb[1]).toBeGreaterThan(g.rgb[0]);
    expect(g.rgb[1]).toBeGreaterThan(g.rgb[2]);
    expect(mixIds(['blue', 'yellow']).rgb).toEqual(g.rgb);
  });
  test('snapping uses SNAP_DELTA_E', () => {
    for (let i = 0; i < 40; i++) {
      const a = COLOURS[(i * 7) % COLOURS.length].id, b = COLOURS[(i * 13 + 5) % COLOURS.length].id;
      if (a === b) continue;
      const r = mixIds([a, b]);
      if (r.snappedId) {
        expect(r.snapDeltaE).toBeLessThanOrEqual(SNAP_DELTA_E);
        expect(r.rgb).toEqual(getColour(r.snappedId).rgb);
      } else {
        expect(nearestColour(r.rawRgb).deltaE).toBeGreaterThan(SNAP_DELTA_E);
      }
    }
  });
  test('difference is a separate compositing mode', () => {
    expect(differenceRgb([200, 10, 90], [50, 60, 90])).toEqual([150, 50, 0]);
    expect(differenceRgb([12, 200, 99], [12, 200, 99])).toEqual([0, 0, 0]);
    expect(resolveColour({ mix: ['vermilion'], difference: ['vermilion'] }).colourId).toBe('black');
    const mixed = resolveColour({ mix: ['vermilion', 'teal'] });
    const diffed = resolveColour({ mix: ['vermilion'], difference: ['teal'] });
    expect(diffed.rawRgb).toEqual(differenceRgb(getColour('vermilion').rgb, getColour('teal').rgb));
    expect(diffed.rawRgb).not.toEqual(mixed.rawRgb);
  });
  test('resolveColour semantics', () => {
    expect(resolveColour({}).colourId).toBe(BLANK_ID);
    expect(resolveColour({ mix: [], difference: [] }).rgb).toEqual(BLANK.rgb);
    expect(resolveColour({ difference: ['teal'] }).rawRgb).toEqual(differenceRgb(BLANK.rgb, getColour('teal').rgb));
    expect(resolveColour({ mix: ['yellow', 'blue', 'yellow'] }).rgb).toEqual(mixIds(['yellow', 'blue']).rgb);
    // Difference order is canonical, so the result is order independent.
    const a = resolveColour({ mix: ['yellow'], difference: ['teal', 'vermilion'] });
    const b = resolveColour({ mix: ['yellow'], difference: ['vermilion', 'teal', 'teal'] });
    expect(a).toBe(b);
  });
  test('findRecipes enumerates distinct subsets and flags duplicate results', () => {
    const rec = findRecipes(['vermilion', 'yellow', 'ultramarine']);
    expect(rec.length).toBe(7);
    const withDiff = findRecipes(['vermilion', 'yellow', 'ultramarine'], { allowDifference: true, maxDifference: 3 });
    expect(withDiff.length).toBe(3 ** 3 - 1);
    for (const r of rec) for (const k of r.sameResultAs) expect(rec.find((x) => x.key === k)).toBeTruthy();
    const dupInput = findRecipes(['vermilion', 'vermilion', 'yellow']);
    expect(dupInput.length).toBe(3);
  });
  test('mixingTable covers 2^n − 1 subsets', () => {
    const t = mixingTable(['red', 'yellow', 'blue', 'white']);
    expect(Object.keys(t).length).toBe(15);
    expect(t['blue+red+white+yellow'].rgb).toEqual(mixIds(['white', 'yellow', 'red', 'blue']).rgb);
  });
});

describe('palette', () => {
  test('generated palettes satisfy the 50% rule and distinguishability across seeds', () => {
    let made = 0;
    for (let s = 0; s < 60; s++) {
      const rng = createRng(`c010${s.toString(16).padStart(28, '0')}`);
      const k = 2 + (s % 2);
      const rc = recipeCandidates(rng.fork('recipe'), { ingredientCount: k, allowDifference: s % 4 === 0, count: 2 });
      expect(rc.length).toBeGreaterThan(0);
      const r = rc[0];
      const ing = [...r.mix, ...r.difference];
      const activeCount = Math.min(5, ing.length + 1 + (s % 2));
      const strategy = s % 3 === 0 ? undefined : STRATEGY_IDS[s % STRATEGY_IDS.length];
      const p = generatePalette(rng.fork('palette'), { activeCount, targetId: r.targetId, ingredientIds: ing, strategy });
      if (!p) continue;
      made++;
      expect(p.active.length).toBe(activeCount);
      for (const id of [r.targetId, ...ing]) expect(p.active).toContain(id);
      const ev = evaluatePalette(p);
      expect(ev.ok).toBe(true);
      expect(largestDistinctSet(p.active)).toBeGreaterThanOrEqual(Math.ceil(activeCount / 2));
      for (let i = 0; i < p.active.length; i++)
        for (let j = i + 1; j < p.active.length; j++)
          expect(deltaE2000(rgbToLab(getColour(p.active[i]).rgb), rgbToLab(getColour(p.active[j]).rgb))).toBeGreaterThanOrEqual(MIN_PAIR_DELTA_E);
      expect(contrastRatio(getColour(p.ink).rgb, getColour(p.background).rgb)).toBeGreaterThanOrEqual(4.5);
      expect(p.roles[r.targetId]).toBe('target');
      expect(scorePalette(p)).toBeGreaterThan(0);
    }
    expect(made).toBeGreaterThanOrEqual(48);
  });
  test('deterministic for the same seed', () => {
    const opts = { activeCount: 3, targetId: 'leaf-green', ingredientIds: ['yellow', 'blue'] };
    const a = generatePalette(createRng('feedface'), opts);
    const b = generatePalette(createRng('feedface'), opts);
    expect(a).toEqual(b);
  });
  test('returns null when constraints are impossible', () => {
    const rng = createRng('00ff');
    // More required colours than slots.
    expect(generatePalette(rng, { activeCount: 2, requiredIds: ['red', 'blue', 'yellow'] })).toBeNull();
    // Required gameplay colours indistinguishable from each other (ΔE2000 < 12).
    expect(generatePalette(rng, { activeCount: 3, ingredientIds: ['red', 'vermilion'] })).toBeNull();
  });
  test('evaluatePalette flags rule breaks and proportion problems', () => {
    const bad = {
      strategy: 'analogous', strategies: ['analogous'], background: 'white', ink: 'light-grey', paper: 'white', paperInk: 'light-grey',
      active: ['red', 'vermilion', 'scarlet', 'crimson'], accent: null, target: null, roles: {}, report: { anchorHue: 30, attempts: 0, evaluation: null, score: 0 },
    };
    const ev = evaluatePalette(/** @type {any} */ (bad), { red: 0.7, white: 0.3 });
    expect(ev.ok).toBe(false);
    expect(ev.distinctCount).toBeLessThan(2);
    expect(ev.issues.some((s) => s.includes('contrast'))).toBe(true);
    expect(ev.warnings.some((s) => s.includes('dominates'))).toBe(true);
    expect(HIGHLY_DISTINCT_DELTA_E).toBe(25);
  });
});

describe('recipe candidates', () => {
  test('targets are what resolveColour actually yields, distinct from ingredients, all ingredients necessary', () => {
    for (const k of [1, 2, 3, 4]) {
      const rng = createRng(`ab${k}`);
      const rc = recipeCandidates(rng, { ingredientCount: k, allowDifference: k === 1 || k === 3, requireDifference: k === 1, count: 6 });
      expect(rc.length).toBeGreaterThan(0);
      for (const r of rc) {
        const res = resolveColour({ mix: r.mix, difference: r.difference });
        expect(res.colourId).toBe(r.targetId);
        const ing = [...r.mix, ...r.difference];
        expect(ing.length).toBe(k);
        for (const id of ing) expect(deltaE2000(rgbToLab(getColour(id).rgb), rgbToLab(getColour(r.targetId).rgb))).toBeGreaterThanOrEqual(12);
        expect(checkRecipe(r.mix, r.difference)).toEqual(r);
      }
    }
  });
  test('seeded and reproducible', () => {
    const a = recipeCandidates(createRng('1234'), { ingredientCount: 2, count: 5 });
    const b = recipeCandidates(createRng('1234'), { ingredientCount: 2, count: 5 });
    expect(a).toEqual(b);
    expect(a.length).toBe(5);
  });
});
