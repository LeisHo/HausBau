// @ts-check
// Geometric framework helpers: modular grids, rects, rotated boxes. All in poster units.

/** @typedef {{x:number,y:number,w:number,h:number}} Rect */

/**
 * @typedef {Object} Grid
 * @property {number} cols
 * @property {number} rows
 * @property {number} gutter
 * @property {number} margin
 * @property {number} colW
 * @property {number} rowH
 * @property {number[]} xs   column left edges
 * @property {number[]} ys   row top edges
 */

/**
 * @param {number} W @param {number} H @param {number} cols @param {number} rows
 * @param {number} margin @param {number} gutter
 * @returns {Grid}
 */
export function makeGrid(W, H, cols, rows, margin, gutter) {
  const colW = (W - 2 * margin - (cols - 1) * gutter) / cols;
  const rowH = (H - 2 * margin - (rows - 1) * gutter) / rows;
  const xs = Array.from({ length: cols }, (_, i) => r2(margin + i * (colW + gutter)));
  const ys = Array.from({ length: rows }, (_, i) => r2(margin + i * (rowH + gutter)));
  return { cols, rows, gutter: r2(gutter), margin: r2(margin), colW: r2(colW), rowH: r2(rowH), xs, ys };
}

/** Horizontal span of columns [c0, c0+n). @param {Grid} g @param {number} c0 @param {number} n */
export function colSpan(g, c0, n) {
  c0 = Math.max(0, Math.min(g.cols - 1, c0));
  n = Math.max(1, Math.min(n, g.cols - c0));
  const x = g.xs[c0];
  return { x, w: r2(g.xs[c0 + n - 1] + g.colW - x) };
}

/** Vertical span of rows [r0, r0+n). @param {Grid} g @param {number} r0 @param {number} n */
export function rowSpan(g, r0, n) {
  r0 = Math.max(0, Math.min(g.rows - 1, r0));
  n = Math.max(1, Math.min(n, g.rows - r0));
  const y = g.ys[r0];
  return { y, h: r2(g.ys[r0 + n - 1] + g.rowH - y) };
}

/** Columns needed for a span at least `w` wide. @param {Grid} g @param {number} w */
export function colsFor(g, w) {
  return Math.min(g.cols, Math.max(1, Math.ceil((w + g.gutter) / (g.colW + g.gutter))));
}

/** All vertical grid lines (both column edges). @param {Grid} g */
export function gridLinesX(g) {
  const out = [];
  for (const x of g.xs) out.push(x, r2(x + g.colW));
  return out;
}

/** @param {Grid} g */
export function gridLinesY(g) {
  const out = [];
  for (const y of g.ys) out.push(y, r2(y + g.rowH));
  return out;
}

/** @param {number} x @param {number} y @param {number} w @param {number} h @returns {Rect} */
export const rect = (x, y, w, h) => ({ x: r2(x), y: r2(y), w: r2(Math.max(0, w)), h: r2(Math.max(0, h)) });

/** @param {Rect} r @param {number} d */
export const inset = (r, d) => rect(r.x + d, r.y + d, r.w - 2 * d, r.h - 2 * d);

/** @param {Rect} a @param {Rect} b */
export function intersectRect(a, b) {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  if (x1 <= x0 || y1 <= y0) return null;
  return rect(x0, y0, x1 - x0, y1 - y0);
}

/** @param {Rect} r */
export const rectCentre = (r) => [r.x + r.w / 2, r.y + r.h / 2];

/** @param {Rect} r @returns {[number,number][]} */
export const rectPoly = (r) => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];

/**
 * Polygon of a w×h box centred at (cx,cy) rotated by rot.
 * @param {number} cx @param {number} cy @param {number} w @param {number} h @param {number} rot
 * @returns {[number,number][]}
 */
export function rotatedBox(cx, cy, w, h, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [r2(cx + x * c - y * s), r2(cy + x * s + y * c)]);
}

/**
 * Largest box of aspect ratio `aspect` (w/h) that fits inside areaW×areaH when rotated by rot.
 * @param {number} areaW @param {number} areaH @param {number} rot @param {number} aspect
 */
export function maxRotatedBox(areaW, areaH, rot, aspect) {
  const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
  const h = Math.min(areaW / (aspect * c + s), areaH / (aspect * s + c));
  return { w: aspect * h, h };
}

/** @param {[number,number][]} poly */
export function polyBounds(poly) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) {
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return rect(x0, y0, x1 - x0, y1 - y0);
}

/** @param {number} v */
export const r2 = (v) => Math.round(v * 100) / 100;
