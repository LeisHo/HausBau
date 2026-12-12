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
  prompt: { stroke: [], fill: ['M4 2.5 H20 V21.5 H4 Z M6.5 5 V19 H17.5 V5 Z', 'M8.5 7.5 H15.5 V9.5 H8.5 Z', 'M8.5 11 H15.5 V13 H8.5 Z', 'M8.5 14.5 H12.5 V16.5 H8.5 Z'] },
  watch: { stroke: ['M2.5 12 C6 5.8 18 5.8 21.5 12 C18 18.2 6 18.2 2.5 12 Z'], fill: [], fillCircle: [[12, 12, 3.4]] },
};

/**
 * ver >= 1 glyphs: Bauhaus primitives only (circles, squares, triangles, straight bars), all filled, no strokes.
 * Rings use two subpaths with fill-rule evenodd.
 * @type {Record<string, {fill:string[]}>}
 */
export const GLYPHS_V1 = {
  start: { fill: ['M6 3.5 L20.5 12 L6 20.5 Z'] },
  reset: { fill: ['M12 3 A9 9 0 1 0 12.01 3 Z M12 7.6 A4.4 4.4 0 1 1 11.99 7.6 Z', 'M12 0.8 L18 5.4 L12 10 Z'] },
  undo: { fill: ['M2.5 12 L11 4.5 V19.5 Z', 'M13.5 9 H21.5 V15 H13.5 Z'] },
  archive: { fill: ['M3 3 h8 v8 h-8 Z', 'M17 3 A4 4 0 1 1 16.99 3 Z', 'M3 21 L11 13 V21 Z', 'M13 13 h8 v3 h-8 Z M13 18 h8 v3 h-8 Z'] },
  resetProgress: { fill: ['M3.5 4 h3.5 v16 h-3.5 Z', 'M20.5 4 L9 12 L20.5 20 Z'] },
  current: { fill: ['M12 2.5 A9.5 9.5 0 1 0 12.01 2.5 Z M12 6.2 A5.8 5.8 0 1 1 11.99 6.2 Z', 'M12 9 A3 3 0 1 0 12.01 9 Z'] },
  sound: { fill: ['M2.5 9 H7 V15 H2.5 Z', 'M8 12 L14.5 5 V19 Z', 'M17 9 H19 V15 H17 Z', 'M20.5 6 H22.5 V18 H20.5 Z'] },
  muted: { fill: ['M2.5 9 H7 V15 H2.5 Z', 'M8 12 L14.5 5 V19 Z', 'M16 8 L17.6 6.6 L22.6 16 L21 17.4 Z', 'M21 6.6 L22.6 8 L17.6 17.4 L16 16 Z'] },
  prompt: { fill: ['M4 2.5 H20 V21.5 H4 Z M6.5 5 V19 H17.5 V5 Z', 'M8.5 7.5 H15.5 V9.5 H8.5 Z', 'M8.5 11 H15.5 V13 H8.5 Z', 'M8.5 14.5 H12.5 V16.5 H8.5 Z'] },
  watch: { fill: ['M1.5 12 L12 4.5 L22.5 12 L12 19.5 Z M12 8.8 A3.2 3.2 0 1 0 12.01 8.8 Z'] },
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
export function iconSvg(name, style, fg, bg, version = 0) {
  if (version >= 1 && GLYPHS_V1[name]) return iconSvgV1(name, style, fg, bg);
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

/** Flat geometric icon (ver >= 1). Styles: solid = bare glyph, block = square plate, cutout = circle plate, line = outlined glyph. */
function iconSvgV1(name, style, fg, bg) {
  const st = normaliseIconStyle(style);
  const plate = st === 'block' || st === 'cutout';
  const col = plate ? bg : fg;
  const parts = [];
  if (st === 'block') parts.push(`<rect x="0" y="0" width="24" height="24" fill="${fg}"/>`);
  if (st === 'cutout') parts.push(`<circle cx="12" cy="12" r="12" fill="${fg}"/>`);
  const inset = plate ? ' transform="translate(12 12) scale(0.6) translate(-12 -12)"' : '';
  const body = GLYPHS_V1[name].fill.map((d) => (st === 'line'
    ? `<path d="${d}" fill="none" stroke="${col}" stroke-width="1.8" stroke-linejoin="miter" fill-rule="evenodd"/>`
    : `<path d="${d}" fill="${col}" fill-rule="evenodd"/>`)).join('');
  parts.push(`<g${inset}>${body}</g>`);
  return `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true" focusable="false" shape-rendering="geometricPrecision">${parts.join('')}</svg>`;
}
