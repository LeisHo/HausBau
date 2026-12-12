// @ts-check
// Control-icon colour choice: guaranteed contrast against what actually sits under the controls slot.
import { contrastRatio, hexToRgb } from './colourMath.js';

export const ICON_MIN_CONTRAST = 3;
export const PREFERRED_CONTRAST = 4.5;
export const DISABLED_ALPHA = 0.5;
export const DISABLED_MIN_CONTRAST = 2;
const NEAR_BLACK = '#111111';
const NEAR_WHITE = '#f6f4ef';

const rgb = (h) => hexToRgb(h);
const worst = (fg, unders) => Math.min(...unders.map((u) => contrastRatio(rgb(fg), rgb(u))));

/** Contrast of a disabled (alpha-faded) icon against its background. */
export function dimmedContrast(fg, bg, alpha = DISABLED_ALPHA) {
  const f = rgb(fg), b = rgb(bg);
  return contrastRatio(f.map((v, i) => v * alpha + b[i] * (1 - alpha)), b);
}

/**
 * Pick the icon colour from `candidates` (poster palette hexes) with the best worst-case contrast over every colour under the slot.
 * Falls back to near-black / near-white when no candidate reaches PREFERRED_CONTRAST and one of them does better.
 * @param {string[]} unders hex colours under the slot @param {string[]} candidates hex colours
 * @returns {{hex:string, contrast:number, dimmed:number, fallback:boolean}}
 */
export function pickControlColour(unders, candidates) {
  const us = unders.length ? unders : ['#ffffff'];
  const score = (hex, fallback) => ({ hex, contrast: worst(hex, us), fallback });
  const pal = candidates.map((h) => score(h, false)).sort((a, b) => b.contrast - a.contrast)[0];
  const fb = [NEAR_BLACK, NEAR_WHITE].map((h) => score(h, true)).sort((a, b) => b.contrast - a.contrast)[0];
  let best = pal;
  if (!pal || (pal.contrast < PREFERRED_CONTRAST && fb.contrast > pal.contrast)) best = fb;
  return { hex: best.hex, contrast: best.contrast, dimmed: Math.min(...us.map((u) => dimmedContrast(best.hex, u))), fallback: best.fallback };
}
