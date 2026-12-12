// @ts-check
// Inline SVG icon set (24×24 grid). Each icon = stroked paths + filled paths, rendered in one of four poster styles.

/** @typedef {{stroke:string[], fill:string[], fillCircle?:[number,number,number][]}} Glyph */

/** @type {Record<string, Glyph>} */
export const GLYPHS = {
  start: { stroke: [], fill: ['M8 4.8 L19.4 12 L8 19.2 Z'] },
  reset: { stroke: ['M6.2 8.2 A7.2 7.2 0 1 1 5 13.6', 'M5.6 3.6 V8.8 H10.8'], fill: [] },
  undo: { stroke: ['M9.2 4.4 L4.4 9.2 L9.2 14', 'M4.4 9.2 H14.2 A5.6 5.6 0 0 1 14.2 20.4 H10'], fill: [] },
  archive: { stroke: [], fill: ['M4 4 h7 v7 h-7 Z', 'M13 4 h7 v7 h-7 Z', 'M4 13 h7 v7 h-7 Z', 'M13 13 h7 v7 h-7 Z'] },
  resetProgress: { stroke: ['M5.5 4.5 V19.5'], fill: ['M19 4.5 L8.5 12 L19 19.5 Z'] },
  current: { stroke: ['M4 9 V4 H9', 'M15 4 H20 V9', 'M20 15 V20 H15', 'M9 20 H4 V15'], fill: [], fillCircle: [[12, 12, 3.2]] },
  sound: { stroke: ['M15.4 8.6 A4.6 4.6 0 0 1 15.4 15.4', 'M18.2 5.8 A8.6 8.6 0 0 1 18.2 18.2'], fill: ['M3.6 9 H7.4 L12.2 4.6 V19.4 L7.4 15 H3.6 Z'] },
  muted: { stroke: ['M15.2 9.2 L20.8 14.8', 'M20.8 9.2 L15.2 14.8'], fill: ['M3.6 9 H7.4 L12.2 4.6 V19.4 L7.4 15 H3.6 Z'] },
  watch: { stroke: ['M2.5 12 C6 5.8 18 5.8 21.5 12 C18 18.2 6 18.2 2.5 12 Z'], fill: [], fillCircle: [[12, 12, 3.4]] },
};

/** Normalise generator icon style names. @returns {'line'|'block'|'solid'|'cutout'} */
export function normaliseIconStyle(s) {
  if (s === 'block' || s === 'square') return 'block';
  if (s === 'cutout' || s === 'circle') return 'cutout';
  if (s === 'line' || s === 'outlined') return 'line';
  return 'solid';
}

/**
 * SVG markup. `fg` draws the glyph, `bg` is the container colour for block/cutout styles.
 * @param {string} name @param {string} style @param {string} fg @param {string} bg
 */
export function iconSvg(name, style, fg, bg) {
  const g = GLYPHS[name];
  const st = normaliseIconStyle(style);
  const glyphCol = st === 'block' || st === 'cutout' ? bg : fg;
  const sw = st === 'line' ? 1.9 : 2.6;
  const parts = [];
  if (st === 'block') parts.push(`<rect x="0.5" y="0.5" width="23" height="23" fill="${fg}"/>`);
  if (st === 'cutout') parts.push(`<circle cx="12" cy="12" r="11.5" fill="${fg}"/>`);
  const inset = st === 'block' || st === 'cutout' ? ' transform="translate(12 12) scale(0.62) translate(-12 -12)"' : '';
  const inner = [];
  for (const d of g.stroke) inner.push(`<path d="${d}" fill="none" stroke="${glyphCol}" stroke-width="${st === 'line' ? sw : sw / (inset ? 0.62 : 1) * 0.8}" stroke-linecap="square" stroke-linejoin="miter"/>`);
  for (const d of g.fill) {
    inner.push(st === 'line'
      ? `<path d="${d}" fill="none" stroke="${glyphCol}" stroke-width="${sw}" stroke-linejoin="miter"/>`
      : `<path d="${d}" fill="${glyphCol}"/>`);
  }
  for (const [cx, cy, r] of g.fillCircle || []) inner.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${glyphCol}"/>`);
  parts.push(`<g${inset}>${inner.join('')}</g>`);
  return `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true" focusable="false">${parts.join('')}</svg>`;
}
