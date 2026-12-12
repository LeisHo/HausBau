// @ts-check
// Generation across seeds and levels 0-60 (prompt v2 rev04 §12 "Generation"): sampled levels, bounded runtime.
import { describe, it, expect } from 'vitest';
import { generateLevel } from '../src/level/generator.js';
import { validateLevel } from '../src/level/validator.js';
import { specFor, CAP_LEVEL } from '../src/level/difficulty.js';
import { simulateLevel, startTransforms } from '../src/rules/judge.js';
import { resolveColour } from '../src/colour/mixing.js';
import { createRng } from '../src/core/rng.js';

const SEEDS = ['a1b2c3d4e5f60718293a4b5c6d7e8f90', '0f1e2d3c4b5a69788796a5b4c3d2e1f0', '5eed5eed5eed5eed5eed5eed5eed5eed'];
const LEVELS = [0, 1, 2, 3, 4, 5, 8, 9, 10, 12, 15, 17, 18, 20, 21, 24, 26, 29, 33, 40, 47, 60];
const TIMEOUT = 600000;

/** @type {Map<string, any>} */
const cache = new Map();
const gen = (seed, level, orientation = 'landscape') => {
  const key = `${seed}:${level}:${orientation}`;
  if (!cache.has(key)) {
    const t = Date.now();
    const d = generateLevel(seed, level, { orientation });
    d._ms = Date.now() - t;
    cache.set(key, d);
  }
  return cache.get(key);
};
const sample = () => {
  const out = [];
  SEEDS.forEach((seed, i) => LEVELS.forEach((level, j) => { if ((i + j) % 2 === 0 || i === 0) out.push({ seed, level, orientation: (i + j) % 3 === 0 ? 'portrait' : 'landscape' }); }));
  return out;
};
const SAMPLE = sample();

describe('progression table', () => {
  it('rows 0-40 exist; above the cap levels reuse row 40', () => {
    for (let l = 0; l <= 60; l++) {
      const s = specFor(l);
      expect(s.level).toBe(l);
      expect(s.capped).toBe(l > CAP_LEVEL);
      if (l > CAP_LEVEL) expect(s.family).toBe(specFor(CAP_LEVEL).family);
      expect(s.colours[1]).toBeLessThanOrEqual(5);
      expect(s.collisionMode).toBe(l <= 4 ? 'allSolid' : 'byColour');
    }
  });
});

describe('generation (sampled seeds x levels 0-60)', () => {
  it('every sampled level generates, validates, and respects the table', () => {
    for (const { seed, level, orientation } of SAMPLE) {
      const d = gen(seed, level, orientation);
      const spec = specFor(level);
      expect(d.schema).toBe(2);
      expect(d.level).toBe(level);
      expect(d.validation.ok, `${seed}:${level} ${d.validation.reasons}`).toBe(true);
      const colours = new Set(d.objects.filter((o) => o.role !== 'decorative').map((o) => o.colourId));
      expect(colours.size).toBeGreaterThanOrEqual(spec.colours[0]);
      expect(colours.size).toBeLessThanOrEqual(Math.min(5, spec.colours[1]));
      expect(d.collisionMode).toBe(spec.collisionMode);
      expect(d.destination.y).toBeCloseTo(d.frame.y + d.frame.h, 3);
      // Controls: Start always; Undo from 3; Archive from 1; level 0 Start only.
      expect(d.controls.start).toBe(true);
      expect(d.controls.undo).toBe(level >= 3);
      expect(d.controls.archive).toBe(level >= 1);
      // Fine print present and fitted (the copy hook owns the line cap), mandatory copy kept.
      expect(d.fine.lines.length).toBeGreaterThan(0);
      expect(d.fine.overflow).toBe(false);
      const mand = d.fine.mandatorySetIds;
      for (const id of mand) expect(d.fine.lines.some((ln) => ln.setId === id)).toBe(true);
      expect(d.texts.some((t) => t.id === 'fine')).toBe(true);
      // Fine print stays legible on a 375 px wide phone (>= 9 CSS px) and controls contrast with what is under them.
      const md = Math.min(d.poster.width, d.poster.height);
      for (const t of d.texts.filter((x) => x.role === 'fine')) expect(t.size / md * 375, `${level} fine size`).toBeGreaterThanOrEqual(8.95);
      expect(d.controls.contrast, `${level} controls contrast`).toBeGreaterThanOrEqual(3);
      // Target colour or palette shown in the poster from level 5.
      if (level >= 5) expect(!!d.composition.swatchSlot || d.texts.some((t) => t.role === 'colour' || t.role === 'palette')).toBe(true);
    }
  }, TIMEOUT);

  it('level 0 self-wins, has at least 3 pieces and one is touched', () => {
    for (const seed of SEEDS) {
      const d = gen(seed, 0);
      expect(d.objects.length).toBeGreaterThanOrEqual(3);
      expect(d.validation.checks.selfWin).toBe(true);
      expect(d.validation.checks.touched.some((id) => d.objects.some((o) => o.id === id))).toBe(true);
      expect(d.controls.undo || d.controls.archive).toBe(false);
      expect(d.objects.every((o) => o.role !== 'movable')).toBe(true);
    }
  }, TIMEOUT);

  it('levels 1+ never win untouched; the solution wins with the real physics', () => {
    for (const { seed, level, orientation } of SAMPLE) {
      if (level === 0) continue;
      const d = gen(seed, level, orientation);
      expect(simulateLevel(d).success).toBe(false);
      if (!d.requirements.live) expect(simulateLevel(d, { transforms: { ...startTransforms(d), ...d.solution.transforms } }).success).toBe(true);
      else expect(simulateLevel(d, { transforms: { ...startTransforms(d), ...d.solution.transforms }, actions: d.solution.actions }).success).toBe(true);
    }
  }, TIMEOUT);

  it('mechanic requirements per level', () => {
    for (const seed of SEEDS.slice(0, 2)) {
      const l5 = gen(seed, 5);
      expect(l5.target.recipes[0].mix.length).toBe(2);
      expect(l5.target.recipes[0].mix).not.toContain(l5.target.colourId);
      expect(l5.requirements.noPlainWin).toBe(true);
      const l9 = gen(seed, 9);
      expect(l9.target.recipes.length).toBe(2);
      const [p, q] = l9.target.recipes.map((r) => r.mix.slice().sort().join('+'));
      expect(p).not.toBe(q);
      for (const r of l9.target.recipes) expect(resolveColour({ mix: r.mix, difference: [] }).colourId).toBe(l9.target.colourId);
      const l15 = gen(seed, 15);
      expect(l15.requirements.rotationIds.length).toBeGreaterThan(0);
      const l17 = gen(seed, 17);
      expect(l17.target.recipes[0].mix.length).toBe(3);
      const l20 = gen(seed, 20);
      expect(l20.target.kind).toBe('palette');
      expect(l20.target.colourIds.length).toBeGreaterThanOrEqual(2);
      expect(l20.requirements.paletteTwo).toBe(true);
      const l21 = gen(seed, 21);
      expect(l21.requirements.platform).toBe(true);
      expect(l21.objects.some((o) => o.role === 'fixed')).toBe(true);
      const l26 = gen(seed, 26);
      expect(l26.requirements.live).toBe(true);
      expect(l26.controls.liveMovement).toBe(true);
      expect(l26.validation.checks.liveWindow).toBeGreaterThanOrEqual(0.8);
      expect(l26.solution.actions[0].t).toBeGreaterThan(0);
    }
  }, TIMEOUT);

  it('is deterministic from (seed, level) and varies between levels', () => {
    const a = generateLevel(SEEDS[0], 6), b = generateLevel(SEEDS[0], 6);
    const strip = (d) => JSON.stringify({ ...d, validation: { ...d.validation, ms: 0, totalMs: 0, phaseMs: {} } });
    expect(strip(a)).toBe(strip(b));
    const c = gen(SEEDS[0], 7);
    expect(c.target.colourId === a.target.colourId && c.style.familyId === a.style.familyId && c.ball.x === a.ball.x).toBe(false);
  }, TIMEOUT);

  it('validator rejects a level whose solution is removed or whose start already wins', () => {
    const d = structuredClone(gen(SEEDS[0], 6));
    const broken = { ...d, solution: { ...d.solution, steps: [] } };
    expect(validateLevel(broken, { rng: createRng(SEEDS[1]) }).ok).toBe(false);
    const open = structuredClone(d);
    for (const s of open.solution.steps) Object.assign(open.objects.find((o) => o.id === s.objectId), { x: s.x, y: s.y, rot: s.rot });
    expect(validateLevel(open, { rng: createRng(SEEDS[1]) }).ok).toBe(false);
  }, TIMEOUT);

  it('generation time per level is measured (target well under 2 s median)', () => {
    const ms = [...cache.values()].map((d) => d._ms).sort((x, y) => x - y);
    const median = ms[Math.floor(ms.length / 2)];
    console.log(`generation ms: n=${ms.length} median=${median} p90=${ms[Math.floor(ms.length * 0.9)]} max=${ms[ms.length - 1]}`);
    expect(median).toBeLessThan(4000);
  });
});
