// @ts-check
// Border treatment: outer poster boundary → border bands → inner playable image frame.
import { rect, r2 } from './framework.js';

/**
 * @typedef {import('./framework.js').Rect} Rect
 * @typedef {Object} Border
 * @property {string} kind          keyline|hairline|base-band|masthead|side-column|offset
 * @property {Rect} frame           playable image frame (filled with the background colour)
 * @property {{top:number,right:number,bottom:number,left:number}} bands  band thickness per side
 * @property {string} colour        border fill colour id
 * @property {string|null} rule     keyline colour id drawn on the frame edge, or null
 * @property {number} ruleWidth
 * @property {Rect[]} bandRects     top, right, bottom, left band rectangles (poster units)
 */

/** Border kinds allowed per orientation, with default weights; style families can reweight. */
const KINDS = {
  keyline: 1, hairline: 0.8, 'base-band': 1.1, masthead: 0.8, 'side-column': 1, offset: 0.8,
};

/**
 * @param {import('../core/rng.js').Rng} rng
 * @param {{width:number,height:number}} poster
 * @param {any} style  StyleSpec (optional `borders` weights)
 * @param {any} palette
 * @param {number} [minBottom] least bottom band height, for fine print that needs room
 * @returns {Border}
 */
export function chooseBorder(rng, poster, style, palette, minBottom = 0, version = 0) {
  const W = poster.width, H = poster.height, md = Math.min(W, H);
  const land = W >= H;
  const weights = { ...KINDS, ...(style.borders || {}) };
  if (!land) weights['side-column'] = 0;
  const kind = rng.weighted(Object.keys(weights).filter((k) => weights[k] > 0), (k) => weights[k]);
  const thin = md * rng.pick([0.032, 0.038, 0.045]);
  const b = { top: thin, right: thin, bottom: thin, left: thin };
  if (kind === 'hairline') { const t = md * 0.024; b.top = b.right = b.bottom = b.left = t; }
  if (kind === 'base-band') b.bottom = H * rng.pick([0.15, 0.18, 0.22]);
  if (kind === 'masthead') b.top = H * rng.pick([0.13, 0.16, 0.19]);
  if (kind === 'side-column') b[rng.pick(['left', 'right'])] = W * rng.pick([0.2, 0.24, 0.28]);
  if (kind === 'offset') { b.bottom = md * rng.pick([0.08, 0.1]); b.top = thin * 1.3; }
  if (version >= 1 && !Object.values(b).some((v) => v >= md * 0.1)) {
    // ver 1: more posters get a thick band, so the main text can live in the border (Leis item b).
    const rv = rng.fork('v1band');
    if (rv.chance(0.5)) {
      const side = rv.pick(land ? ['top', 'bottom', 'left', 'right'] : ['top', 'bottom']);
      b[side] = side === 'left' || side === 'right' ? W * rv.pick([0.18, 0.22, 0.26]) : H * rv.pick([0.13, 0.16, 0.19]);
    }
  }
  if (b.bottom < minBottom) b.bottom = minBottom;
  for (const k of Object.keys(b)) b[k] = r2(b[k]);

  const p = palette;
  // Border colour: hairline borders share the background and are drawn by a rule; others take a palette colour.
  let colour, rule = null;
  if (kind === 'hairline') { colour = p.background; rule = p.ink; }
  else {
    colour = rng.weighted([p.paper, p.ink, p.accent].filter(Boolean), (c) => (c === p.paper ? 1.2 : c === p.ink ? 1 : 0.6));
    if (colour === p.background) rule = p.ink;
    else if (rng.chance(0.35)) rule = p.ink !== colour ? p.ink : p.paper;
  }
  const frame = rect(b.left, b.top, W - b.left - b.right, H - b.top - b.bottom);
  const bandRects = [
    rect(0, 0, W, b.top), rect(W - b.right, 0, b.right, H), rect(0, H - b.bottom, W, b.bottom), rect(0, 0, b.left, H),
  ];
  return { kind, frame, bands: b, colour, rule, ruleWidth: r2(Math.max(1.5, md * 0.003)), bandRects };
}

/**
 * Text areas living in the border (never collide with the ball). Thick bands can carry headline or secondary
 * text; thin bands carry editorial meta and small print along the edge.
 * @param {Border} border @param {{width:number,height:number}} poster @param {number} iconSize
 */
export function borderTextAreas(border, poster, iconSize) {
  const W = poster.width, H = poster.height;
  const out = [];
  const f = border.frame;
  const sides = /** @type {const} */ (['top', 'right', 'bottom', 'left']);
  for (const side of sides) {
    const t = border.bands[side];
    const thick = t >= Math.min(W, H) * 0.1;
    const pad = thick ? t * 0.16 : t * 0.18;
    // Text running along a band keeps a real margin from the poster/frame corners, not just the band padding.
    const end = Math.max(pad, Math.min(W, H) * 0.06);
    let r, rotation = 0;
    if (side === 'top') r = rect(f.x + end, pad, f.w - 2 * end, t - 2 * pad);
    else if (side === 'bottom') r = rect(f.x + end, H - t + pad, f.w - 2 * end, t - 2 * pad);
    else if (side === 'left') { r = rect(pad, f.y + end, t - 2 * pad, f.h - 2 * end); if (!thick) rotation = -Math.PI / 2; }
    else { r = rect(W - t + pad, f.y + end, t - 2 * pad, f.h - 2 * end); if (!thick) rotation = Math.PI / 2; }
    out.push({
      id: `border-${side}`, side, thick, rect: r, rotation,
      use: thick ? 'band' : 'edge',
      align: side === 'right' ? 'right' : 'left',
      vAlign: side === 'bottom' ? 'bottom' : side === 'top' ? 'top' : 'middle',
      bg: border.colour,
      canHoldControls: t >= iconSize * 1.25,
    });
  }
  return out;
}
