// @ts-check
import { describe, it, expect } from 'vitest';
import { pickControlColour, dimmedContrast, ICON_MIN_CONTRAST, DISABLED_MIN_CONTRAST } from '../src/colour/controlColour.js';
import { contrastRatio, hexToRgb } from '../src/colour/colourMath.js';

const cr = (a, b) => contrastRatio(hexToRgb(a), hexToRgb(b));

describe('pickControlColour', () => {
  it('avoids a pale icon on a pale border and picks the dark palette colour', () => {
    const r = pickControlColour(['#faeee3'], ['#f6efe3', '#1f2f5c', '#d9b52a']);
    expect(r.hex).toBe('#1f2f5c');
    expect(r.contrast).toBeGreaterThanOrEqual(ICON_MIN_CONTRAST);
    expect(r.fallback).toBe(false);
  });
  it('uses the worst case over every colour under the slot', () => {
    const r = pickControlColour(['#faeee3', '#1f2f5c'], ['#f6efe3', '#1f2f5c', '#d9b52a']);
    const worst = Math.min(cr(r.hex, '#faeee3'), cr(r.hex, '#1f2f5c'));
    expect(r.contrast).toBeCloseTo(worst, 5);
    // a mid-tone candidate beats both extremes when the slot straddles light and dark
    expect(pickControlColour(['#faeee3', '#1f2f5c'], ['#f6efe3', '#1f2f5c', '#8a8f9c']).hex).toBe('#8a8f9c');
  });
  it('falls back to near-black or near-white when no palette colour reaches contrast', () => {
    const light = pickControlColour(['#f4ecdc'], ['#efe6d2', '#e8dcc0']);
    expect(light.fallback).toBe(true);
    expect(light.hex).toBe('#111111');
    const dark = pickControlColour(['#161a2b'], ['#1d2238', '#262c44']);
    expect(dark.fallback).toBe(true);
    expect(dark.hex).toBe('#f6f4ef');
  });
  it('keeps the disabled state visible but fainter', () => {
    for (const [under, cands] of [['#faeee3', ['#1f2f5c']], ['#161a2b', ['#f2e9d0']], ['#d9b52a', ['#1b1b19']]]) {
      const r = pickControlColour([under], cands);
      expect(r.dimmed).toBeGreaterThanOrEqual(DISABLED_MIN_CONTRAST);
      expect(r.dimmed).toBeLessThan(r.contrast);
      expect(dimmedContrast(r.hex, under)).toBeCloseTo(r.dimmed, 5);
    }
  });
  it('handles an empty under list and empty candidates', () => {
    expect(pickControlColour([], []).hex).toBe('#111111');
  });
});
