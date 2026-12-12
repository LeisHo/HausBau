// @ts-check
// Composition, style and difficulty tests (puzzle generation/validation is on hold pending the objective).
import { describe, it, expect } from 'vitest';
import { createRng } from '../src/core/rng.js';
import { STYLE_FAMILIES, chooseStyle } from '../src/style/styles.js';
import { STRATEGIES, STRUCTURAL_IDS } from '../src/composition/strategies.js';
import { pointInPolygon, circlePolygon, overlapArea } from '../src/core/geometry.js';
import { difficultyFor, GENERATION } from '../src/level/difficulty.js';
import { planPoster } from '../src/level/posterPlan.js';
import { fitText, approxMeasure } from '../src/composition/typeset.js';

const SEED = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const geomPoly = (s) => (s.type === 'circle' ? circlePolygon(s.cx, s.cy, s.r, 32) : s.points);
const inRect = (R, x, y) => x >= R.x - 1e-6 && x <= R.x + R.w + 1e-6 && y >= R.y - 1e-6 && y <= R.y + R.h + 1e-6;

const plans = [];
for (const orientation of /** @type {const} */ (['landscape', 'portrait'])) {
  const history = { strategies: [], styles: [], borders: [] };
  for (let level = 1; level <= 6; level++) {
    const p = planPoster({ sessionSeed: SEED, level, orientation, history });
    plans.push({ orientation, level, p });
    if (p) { history.strategies.unshift(p.composition.strategyIds); history.styles.unshift(p.style.familyId); history.borders.unshift(p.composition.border.kind); }
  }
}

describe('styles', () => {
  it('every family references known strategies and has border weights', () => {
    for (const f of STYLE_FAMILIES) {
      for (const s of f.structural) expect(STRUCTURAL_IDS).toContain(s);
      for (const m of f.modifiers) expect(STRATEGIES[m]?.kind).toBe('modifier');
      expect(Object.keys(f.borders).length).toBeGreaterThan(0);
    }
  });
  it('recency lowers the chance of repeating a family', () => {
    const rng = createRng(SEED);
    let repeats = 0;
    for (let i = 0; i < 300; i++) if (chooseStyle(rng, { recent: ['bauhaus'] }).familyId === 'bauhaus') repeats++;
    expect(repeats).toBeLessThan(300 / STYLE_FAMILIES.length);
  });
});

describe('difficulty', () => {
  it('onboarding teaches drag then rotate', () => {
    expect(difficultyFor(1).newMechanics).toEqual(['drag']);
    expect(difficultyFor(3).newMechanics).toEqual(['rotate']);
    expect(difficultyFor(4).tier).toBe('onboarding');
  });
  it('milestones every five levels; colour counts stay within tier caps', () => {
    for (let l = 5; l <= 120; l++) {
      const d = difficultyFor(l);
      expect(d.isMilestone).toBe(l % GENERATION.milestones.every === 0);
      expect(d.params.activeColours).toBeGreaterThanOrEqual(d.params.colourRange[0]);
      expect(d.params.activeColours).toBeLessThanOrEqual(Math.min(5, d.params.colourRange[1]));
    }
  });
  it('rating trends upward across tiers', () => {
    const avg = (a, b) => { let s = 0; for (let l = a; l <= b; l++) s += difficultyFor(l).rating; return s / (b - a + 1); };
    expect(avg(5, 9)).toBeLessThan(avg(15, 24));
    expect(avg(15, 24)).toBeLessThan(avg(40, 49));
  });
});

describe('typeset', () => {
  it('fits text and respects the area', () => {
    const f = fitText('Studies in Passage', 300, 200, { fontId: 'archivo', lang: 'en', weight: 700, letterSpacing: 0, upper: false, lineHeight: 1, maxLines: 2, minSize: 10, maxSize: 200 });
    expect(f).not.toBeNull();
    expect(f.w).toBeLessThanOrEqual(300);
    expect(f.h).toBeLessThanOrEqual(200);
    expect(approxMeasure('MMM', 'archivo', 10).width).toBeGreaterThan(approxMeasure('iii', 'archivo', 10).width);
  });
});

describe('composition (rev03 frame model)', () => {
  it('produces a plan for every level in both orientations', () => {
    for (const { p } of plans) expect(p).not.toBeNull();
  });

  it('is deterministic for a seed and level', () => {
    const a = planPoster({ sessionSeed: SEED, level: 3 });
    const b = planPoster({ sessionSeed: SEED, level: 3 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('frame sits inside the poster; destination is the frame bottom edge', () => {
    for (const { p } of plans) {
      const { frame: F, destination: D } = p.composition;
      expect(F.x).toBeGreaterThanOrEqual(0);
      expect(F.y).toBeGreaterThanOrEqual(0);
      expect(F.x + F.w).toBeLessThanOrEqual(p.poster.width + 1e-6);
      expect(F.y + F.h).toBeLessThanOrEqual(p.poster.height + 1e-6);
      expect(D.kind).toBe('frame-bottom');
      expect(D.y).toBeCloseTo(F.y + F.h, 1);
    }
  });

  it('in-frame geometry stays in the frame and is classified by colour', () => {
    for (const { p } of plans) {
      const C = p.composition;
      for (const d of C.decor) {
        expect(d.interactive).toBe(false);
        if (d.layer === 'border') { expect(d.collision).toBe('none'); continue; }
        expect(d.layer).toBe('frame');
        for (const [x, y] of geomPoly(d.shape)) expect(inRect(C.frame, x, y)).toBe(true);
        const passable = d.colour === C.passable.background || d.colour === C.passable.target;
        expect(d.collision).toBe(passable ? 'passable' : 'solid');
      }
    }
  });

  it('ball start is in the upper frame, clear of solid geometry and text', () => {
    for (const { p } of plans) {
      const { ball, frame: F, decor, textSlots } = p.composition;
      expect(inRect(F, ball.x, ball.y)).toBe(true);
      expect(ball.y - F.y).toBeLessThanOrEqual(F.h * 0.32);
      const disc = circlePolygon(ball.x, ball.y, ball.r, 24);
      for (const d of decor) if (d.collision === 'solid') expect(overlapArea(disc, geomPoly(d.shape))).toBeLessThan(1);
      for (const t of textSlots) expect(pointInPolygon([ball.x, ball.y], [[t.box.x, t.box.y], [t.box.x + t.box.w, t.box.y], [t.box.x + t.box.w, t.box.y + t.box.h], [t.box.x, t.box.y + t.box.h]])).toBe(false);
    }
  });

  it('typography carries a primary plus editorial detail', () => {
    for (const { p } of plans) {
      const tiers = p.composition.textSlots.map((t) => t.tier);
      expect(tiers).toContain('primary');
      expect(p.composition.textSlots.some((t) => t.role === 'colour')).toBe(true);
      expect(p.composition.textSlots.some((t) => t.role === 'level')).toBe(true);
    }
  });

  it('colour-name text is never set in a different chromatic hue', () => {
    for (const { p } of plans) {
      const pal = p.palette;
      for (const t of p.composition.textSlots) if (t.role === 'colour') expect([pal.ink, pal.paper, pal.paperInk, pal.target]).toContain(t.colourId);
    }
  });

  it('composition strategies vary across consecutive posters', () => {
    const land = plans.filter((x) => x.orientation === 'landscape').map((x) => x.p.composition.strategyIds[0]);
    expect(new Set(land).size).toBeGreaterThanOrEqual(3);
  });
});
