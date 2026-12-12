// @ts-check
// Composition map: protected / restricted / open zones and free-space search (parking, slots).
import { rotatedBox, rect, r2 } from './framework.js';
import { overlapArea, polygonArea, pointInPolygon } from '../core/geometry.js';

/**
 * @typedef {import('./framework.js').Rect} Rect
 * @typedef {[number,number][]} Poly
 * @typedef {{ protected: {poly:Poly, source:string}[], restricted: {poly:Poly, tolerance:number, source:string}[], open: Rect[] }} Zones
 */

/**
 * Adaptive protection for one laid-out text block. Padding and tolerance scale with size, weight,
 * ink density and contrast; denser objects nearby tighten tolerance.
 * @param {any} block   TextBlock (+ lines) laid out in poster units
 * @param {{ contrast:number, minDim:number, objectDensity:number }} ctx
 */
export function textZoneFor(block, ctx) {
  const wn = Math.min(1, Math.max(0, (block.weight - 300) / 600));
  const inkW = (block.lines || [block.text]).reduce((s, l) => s + Math.min(block.box.w, l.length * block.size * 0.55), 0);
  const density = Math.min(1, (inkW * block.size * 0.72) / Math.max(1, block.box.w * block.box.h));
  const lowContrast = ctx.contrast < 4.5;
  const pad = block.size * (0.08 + 0.12 * wn + 0.1 * density + (lowContrast ? 0.08 : 0)) + ctx.minDim * 0.006;
  const large = block.size >= ctx.minDim * 0.035;
  const protectedTier = block.id === 'fine' || block.tier === 'primary' || block.tier === 'secondary' || (block.tier === 'tertiary' && (large || lowContrast));
  const tolBase = 0.32 - 0.15 * density - 0.1 * wn - (lowContrast ? 0.1 : 0);
  const tolerance = r2(Math.min(0.35, Math.max(0.05, tolBase * (1 - 0.3 * ctx.objectDensity))));
  const cx = block.box.x + block.box.w / 2, cy = block.box.y + block.box.h / 2;
  const inner = rotatedBox(cx, cy, block.box.w + 2 * pad, block.box.h + 2 * pad, block.rotation);
  const halo = rotatedBox(cx, cy, block.box.w + 5 * pad, block.box.h + 5 * pad, block.rotation);
  return {
    protection: protectedTier ? 'protected' : 'restricted',
    pad: r2(pad),
    density: r2(density),
    protectedPoly: protectedTier ? inner : null,
    restricted: protectedTier
      ? { poly: halo, tolerance: r2(Math.min(0.6, tolerance + 0.25)) }
      : { poly: inner, tolerance },
  };
}

/**
 * Boolean occupancy grid over the poster.
 */
export class Occupancy {
  /** @param {number} W @param {number} H @param {number} cell */
  constructor(W, H, cell) {
    this.W = W; this.H = H; this.cell = cell;
    this.nx = Math.ceil(W / cell); this.ny = Math.ceil(H / cell);
    this.blocked = new Uint8Array(this.nx * this.ny);
  }
  /** @param {Rect} r */
  blockRect(r) {
    const i0 = Math.max(0, Math.floor(r.x / this.cell)), i1 = Math.min(this.nx - 1, Math.ceil((r.x + r.w) / this.cell) - 1);
    const j0 = Math.max(0, Math.floor(r.y / this.cell)), j1 = Math.min(this.ny - 1, Math.ceil((r.y + r.h) / this.cell) - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.blocked[j * this.nx + i] = 1;
  }
  /** Block every cell whose area touches the polygon (centre or corner inside, conservative). @param {Poly} poly */
  blockPoly(poly) {
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      if (this.blocked[j * this.nx + i]) continue;
      const x = i * this.cell, y = j * this.cell, c = this.cell;
      const pts = [[x + c / 2, y + c / 2], [x, y], [x + c, y], [x, y + c], [x + c, y + c]];
      if (pts.some((p) => pointInPolygon(p, poly)) || poly.some(([px, py]) => px >= x && px <= x + c && py >= y && py <= y + c)) this.blocked[j * this.nx + i] = 1;
    }
  }
  /** @param {number} m  margin to keep clear of poster edges */
  blockMargin(m) {
    this.blockRect(rect(0, 0, this.W, m)); this.blockRect(rect(0, this.H - m, this.W, m));
    this.blockRect(rect(0, 0, m, this.H)); this.blockRect(rect(this.W - m, 0, m, this.H));
  }
  clone() {
    const o = new Occupancy(this.W, this.H, this.cell);
    o.blocked.set(this.blocked);
    return o;
  }
  /**
   * Greedy maximal free rectangles (largest area first), each at least minW×minH.
   * @param {number} minW @param {number} minH @param {number} maxCount
   * @returns {Rect[]}
   */
  freeRects(minW, minH, maxCount) {
    const work = this.clone();
    const out = [];
    const mw = Math.ceil(minW / this.cell), mh = Math.ceil(minH / this.cell);
    while (out.length < maxCount) {
      const best = work.largestFree(mw, mh);
      if (!best) break;
      out.push(rect(best.i * this.cell, best.j * this.cell, Math.min(best.w * this.cell, this.W - best.i * this.cell), Math.min(best.h * this.cell, this.H - best.j * this.cell)));
      for (let j = best.j; j < best.j + best.h; j++) for (let i = best.i; i < best.i + best.w; i++) work.blocked[j * work.nx + i] = 1;
    }
    return out;
  }
  /** Largest free rectangle via histogram method, constrained to ≥ mw×mh cells. Ties break deterministically. */
  largestFree(mw, mh) {
    const heights = new Int32Array(this.nx);
    let best = null;
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) heights[i] = this.blocked[j * this.nx + i] ? 0 : heights[i] + 1;
      for (let i = 0; i < this.nx; i++) {
        let minH = Infinity;
        for (let k = i; k < this.nx && heights[k] > 0; k++) {
          minH = Math.min(minH, heights[k]);
          const w = k - i + 1;
          if (w < mw || minH < mh) continue;
          // Prefer squarer rectangles slightly: parking pieces are roughly isotropic.
          const area = w * minH;
          const aspect = Math.max(w / minH, minH / w);
          const score = area / Math.sqrt(aspect);
          if (!best || score > best.score) best = { i, j: j - minH + 1, w, h: minH, score };
        }
      }
    }
    return best;
  }
  freeFraction() {
    let f = 0;
    for (const b of this.blocked) if (!b) f++;
    return f / this.blocked.length;
  }
}

/**
 * Check a gameplay polygon against the composition map.
 * @param {Poly} poly @param {Zones} zones
 * @returns {{ ok: boolean, protectedOverlap: number, restrictedExcess: number, issues: string[] }}
 */
export function checkAgainstZones(poly, zones) {
  const issues = [];
  let protectedOverlap = 0, restrictedExcess = 0;
  for (const z of zones.protected) {
    const a = overlapArea(poly, z.poly);
    if (a > 1e-3) { protectedOverlap += a; issues.push(`overlaps protected ${z.source}`); }
  }
  for (const z of zones.restricted) {
    const a = overlapArea(poly, z.poly);
    if (a <= 1e-3) continue;
    const frac = a / Math.max(1e-6, polygonArea(z.poly));
    if (frac > z.tolerance) { restrictedExcess += frac - z.tolerance; issues.push(`exceeds restricted ${z.source} (${frac.toFixed(2)} > ${z.tolerance})`); }
  }
  return { ok: issues.length === 0, protectedOverlap, restrictedExcess, issues };
}
