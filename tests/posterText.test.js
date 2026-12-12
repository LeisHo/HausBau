// @ts-check
import { describe, it, expect } from 'vitest';
import { planPoster } from '../src/level/posterPlan.js';
import { wireTextMeasure, posterTextFns, makeCopyHook } from '../src/text/posterText.js';

describe('poster text wiring', () => {
  it('plans posters with real copy, numerals and font metrics across languages', () => {
    wireTextMeasure();
    for (const [i, lang] of ['en', 'fr', 'ja', 'ko', 'hi', 'es'].entries()) {
      const p = planPoster({ sessionSeed: 'feedc0de', level: 10 + i * 13, lang, text: posterTextFns,
        copy: makeCopyHook({ mechanics: ['drag', 'mix'], tier: 1 }) });
      expect(p, lang).toBeTruthy();
      if (!p) continue;
      expect(p.texts.level.text.length).toBeGreaterThan(0);
      expect(p.texts.colour.text.length).toBeGreaterThan(0);
      const t = JSON.stringify(p.texts);
      expect(t).not.toMatch(/\{\w+\}/);
    }
  });
  it('is deterministic for the same seed', () => {
    wireTextMeasure();
    const a = planPoster({ sessionSeed: 'abcd1234', level: 7, text: posterTextFns, copy: makeCopyHook() });
    const b = planPoster({ sessionSeed: 'abcd1234', level: 7, text: posterTextFns, copy: makeCopyHook() });
    expect(JSON.stringify(a?.texts)).toBe(JSON.stringify(b?.texts));
  });
});
