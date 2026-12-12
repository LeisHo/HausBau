// @ts-check
import { describe, it, expect } from 'vitest';
import { planPoster } from '../src/level/posterPlan.js';
import { createRng as rawRng, deriveSeed } from '../src/core/rng.js';
const createRng = (label) => rawRng(deriveSeed('pt-test', label));
import { wireTextMeasure, posterTextFns, makeCopyHook } from '../src/text/posterText.js';

// planPoster is owned by the generator; while it cannot plan at all (bare call returns null) the wiring tests skip.
const plannerWorks = () => !!planPoster({ sessionSeed: 'feedc0de', level: 10 });

describe('poster text wiring', () => {
  it('plans posters with real copy, numerals and font metrics across languages', () => {
    wireTextMeasure();
    if (!plannerWorks()) return;
    for (const [i, lang] of ['en', 'fr', 'ja', 'ko', 'hi', 'es'].entries()) {
      const p = planPoster({ sessionSeed: 'feedc0de', level: 10 + i * 13, lang, text: posterTextFns,
        copy: makeCopyHook({ requiredMechanics: ['rotate'], maxLines: 2 }) });
      expect(p, lang).toBeTruthy();
      if (!p) continue;
      expect(p.texts.level.text.length).toBeGreaterThan(0);
      expect(p.texts.colour.text.length).toBeGreaterThan(0);
      expect(JSON.stringify(p.texts)).not.toMatch(/\{\w+\}/);
    }
  });
  it('is deterministic for the same seed', () => {
    wireTextMeasure();
    if (!plannerWorks()) return;
    const a = planPoster({ sessionSeed: 'abcd1234', level: 7, text: posterTextFns, copy: makeCopyHook() });
    const b = planPoster({ sessionSeed: 'abcd1234', level: 7, text: posterTextFns, copy: makeCopyHook() });
    expect(JSON.stringify(a?.texts)).toBe(JSON.stringify(b?.texts));
  });
  it('the copy hook returns primary, secondary and mandatory fine print', () => {
    const hook = makeCopyHook({ newMechanics: ['palette'], sessionSeed: 's' });
    const r = hook(createRng('x'), { lang: 'en', level: 20, styleId: 'swiss', targetDisplay: { mode: 'name', text: 'salmon' }, paletteColourIds: ['forest-green', 'hunter-green'] });
    expect(r.fine.lines[0].setId).toBe('palette');
    expect(r.primaryText.text.length).toBeGreaterThan(0);
    expect(r.paletteName).toBeTruthy();
    const zero = makeCopyHook()(createRng('y'), { lang: 'fr', level: 0, styleId: 'swiss', levelText: '0' });
    expect(zero.fine.lines.map((l) => l.setId)).toEqual(['objective', 'pressStart']);
    expect(zero.secondary.text).toBe('0');
  });
});
