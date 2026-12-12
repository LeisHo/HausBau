// @ts-check
// Decor generators: background artwork tied to the composition's framework (grid lines, axes, angles, focus points).
import { r2, rect, gridLinesX, gridLinesY } from './framework.js';

/**
 * @typedef {{type:'polygon', points:[number,number][]} | {type:'circle', cx:number, cy:number, r:number}} DecorGeom
 * @typedef {Object} DecorShape
 * @property {string} id
 * @property {DecorGeom} shape
 * @property {string} colour     palette colour id
 * @property {number} z          draw order (lower first)
 * @property {string} role       field|figure|motif|rule|frame
 * @property {string|null} texture
 */

/** @param {number} cx @param {number} cy @param {number} r @param {number} a0 @param {number} a1 @param {number} [segs] */
export function arcPoly(cx, cy, r, a0, a1, segs = 36) {
  /** @type {[number,number][]} */
  const pts = [[r2(cx), r2(cy)]];
  for (let i = 0; i <= segs; i++) {
    const a = a0 + ((a1 - a0) * i) / segs;
    pts.push([r2(cx + r * Math.cos(a)), r2(cy + r * Math.sin(a))]);
  }
  return pts;
}

/** Rotated bar centred at (cx,cy). */
export function barPoly(cx, cy, len, thick, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return /** @type {[number,number][]} */ ([[-len / 2, -thick / 2], [len / 2, -thick / 2], [len / 2, thick / 2], [-len / 2, thick / 2]]
    .map(([x, y]) => [r2(cx + x * c - y * s), r2(cy + x * s + y * c)]));
}

/**
 * Add a decor shape to the plan.
 * @param {any} plan @param {DecorGeom} shape @param {string} colour @param {number} z @param {string} role
 */
export function addDecor(plan, shape, colour, z, role) {
  /** @type {DecorShape} */
  const d = { id: `d${plan.decor.length}`, shape, colour, z, role, texture: null };
  plan.decor.push(d);
  return d;
}

/**
 * Pick a decor colour from the palette, avoiding the background and listed ids.
 * Gameplay-active colours are down-weighted so decor rarely competes with puzzle pieces.
 * @param {any} plan @param {import('../core/rng.js').Rng} rng @param {string[]} [avoid]
 */
export function pickDecorColour(plan, rng, avoid = []) {
  const p = plan.palette;
  const roles = p.roles || {};
  /** @type {[string, number][]} */
  const opts = [];
  const push = (id, w) => { if (id && id !== p.background && !avoid.includes(id) && !opts.some((o) => o[0] === id)) opts.push([id, w]); };
  push(p.accent, 3);
  push(p.ink, 2.2);
  for (const id of p.active || []) push(id, roles[id] === 'decor' || roles[id] === 'structure' ? 3 : roles[id] === 'target' ? 0.9 : 0.5);
  push(p.paper, 1.2);
  if (!opts.length) return p.ink;
  return rng.weighted(opts, (o) => o[1])[0];
}

/** Framework points (grid intersections, axis points, centre) usable as anchors for decor. */
function focusPoints(plan) {
  return plan.focusPoints.length ? plan.focusPoints : [[plan.W / 2, plan.H / 2]];
}

const minDim = (plan) => Math.min(plan.W, plan.H);

/** @type {Record<string, (plan:any, rng:import('../core/rng.js').Rng) => void>} */
export const DECOR = {
  disc(plan, rng) {
    const [cx, cy] = rng.pick(focusPoints(plan));
    const r = minDim(plan) * rng.pick([0.12, 0.18, 0.26, 0.34]);
    addDecor(plan, { type: 'circle', cx: r2(cx), cy: r2(cy), r: r2(r) }, pickDecorColour(plan, rng), 2, 'figure');
  },

  'half-disc'(plan, rng) {
    const g = plan.framework.grid;
    const onX = rng.chance(0.5);
    const lines = onX ? gridLinesY(g) : gridLinesX(g);
    const line = rng.pick(lines);
    const r = minDim(plan) * rng.pick([0.1, 0.15, 0.22]);
    const along = onX ? rng.pick(gridLinesX(g)) : rng.pick(gridLinesY(g));
    const flip = rng.chance(0.5) ? 0 : Math.PI;
    const base = onX ? Math.PI : Math.PI / 2;
    const [cx, cy] = onX ? [along, line] : [line, along];
    addDecor(plan, { type: 'polygon', points: arcPoly(cx, cy, r, base + flip, base + flip + Math.PI) }, pickDecorColour(plan, rng), 3, 'figure');
  },

  'quarter-disc'(plan, rng) {
    const corners = [[0, 0, 0], [plan.W, 0, Math.PI / 2], [plan.W, plan.H, Math.PI], [0, plan.H, -Math.PI / 2]];
    const free = corners.filter(([x, y]) => !plan.claimedCorners.some((c) => c[0] === x && c[1] === y));
    const [x, y, a] = rng.pick(free.length ? free : corners);
    const r = minDim(plan) * rng.pick([0.22, 0.3, 0.4]);
    addDecor(plan, { type: 'polygon', points: arcPoly(x, y, r, a, a + Math.PI / 2) }, pickDecorColour(plan, rng), 1, 'figure');
  },

  'bar-stack'(plan, rng) {
    const ang = rng.pick(plan.angles);
    const n = rng.int(2, 5);
    const g = plan.framework.grid;
    const thick = Math.max(6, g.gutter * rng.pick([0.6, 1, 1.6]));
    const startLen = plan.W * rng.pick([0.35, 0.5, 0.7]);
    const [cx0, cy0] = rng.pick(focusPoints(plan));
    const step = thick * rng.pick([2, 2.6, 3.4]);
    const colour = pickDecorColour(plan, rng);
    const decay = rng.pick([0.62, 0.75, 0.85]);
    for (let i = 0; i < n; i++) {
      const ox = -Math.sin(ang) * step * i, oy = Math.cos(ang) * step * i;
      addDecor(plan, { type: 'polygon', points: barPoly(cx0 + ox, cy0 + oy, startLen * decay ** i, thick, ang) }, colour, 3, 'motif');
    }
  },

  'rule-lines'(plan, rng) {
    const g = plan.framework.grid;
    const thick = Math.max(2, minDim(plan) * 0.004);
    const horiz = rng.chance(0.6);
    const lines = horiz ? gridLinesY(g) : gridLinesX(g);
    const picks = rng.shuffle(lines).slice(0, rng.int(2, 4));
    const colour = plan.palette.ink;
    for (const p of picks) {
      const poly = horiz
        ? [[g.margin, p], [plan.W - g.margin, p], [plan.W - g.margin, p + thick], [g.margin, p + thick]]
        : [[p, g.margin], [p + thick, g.margin], [p + thick, plan.H - g.margin], [p, plan.H - g.margin]];
      addDecor(plan, { type: 'polygon', points: /** @type {any} */ (poly.map(([x, y]) => [r2(x), r2(y)])) }, colour, 4, 'rule');
    }
  },

  triangle(plan, rng) {
    const ang = rng.pick(plan.angles.filter((a) => Math.abs(a) > 0.05).concat([Math.PI / 6]));
    const [cx, cy] = rng.pick(focusPoints(plan));
    const s = minDim(plan) * rng.pick([0.16, 0.24, 0.34]);
    const pts = /** @type {[number,number][]} */ ([[0, 0], [s, 0], [0, -s * Math.tan(Math.abs(ang))]]);
    const flip = rng.chance(0.5) ? -1 : 1;
    addDecor(plan, { type: 'polygon', points: pts.map(([x, y]) => [r2(cx + flip * x), r2(cy + y)]) }, pickDecorColour(plan, rng), 3, 'figure');
  },

  wedge(plan, rng) {
    const ang = plan.framework.angle ?? rng.pick(plan.angles);
    const [cx, cy] = rng.pick(focusPoints(plan));
    const L = Math.max(plan.W, plan.H) * rng.pick([0.45, 0.6]);
    const base = minDim(plan) * rng.pick([0.08, 0.12]);
    const dir = [Math.cos(ang), Math.sin(ang)], nrm = [-dir[1], dir[0]];
    const tail = [cx - dir[0] * L, cy - dir[1] * L];
    const pts = /** @type {[number,number][]} */ ([[cx, cy], [tail[0] + nrm[0] * base, tail[1] + nrm[1] * base], [tail[0] - nrm[0] * base, tail[1] - nrm[1] * base]]);
    addDecor(plan, { type: 'polygon', points: pts.map(([x, y]) => [r2(x), r2(y)]) }, pickDecorColour(plan, rng), 4, 'figure');
  },

  'ray-fan'(plan, rng) {
    const [cx, cy] = plan.framework.centre ?? rng.pick(focusPoints(plan));
    const n = rng.pick([6, 8, 12]);
    const spread = rng.pick([Math.PI / 2, Math.PI * 0.75, Math.PI]);
    const a0 = rng.float(0, Math.PI * 2);
    const R = Math.hypot(plan.W, plan.H);
    const w = spread / n / 2;
    const colour = pickDecorColour(plan, rng);
    for (let i = 0; i < n; i++) {
      const a = a0 + (spread * i) / n;
      addDecor(plan, { type: 'polygon', points: [[r2(cx), r2(cy)], [r2(cx + R * Math.cos(a)), r2(cy + R * Math.sin(a))], [r2(cx + R * Math.cos(a + w)), r2(cy + R * Math.sin(a + w))]] }, colour, 1, 'motif');
    }
  },

  concentric(plan, rng) {
    const [cx, cy] = plan.framework.centre ?? rng.pick(focusPoints(plan));
    const n = rng.int(3, 6);
    const R = minDim(plan) * rng.pick([0.28, 0.38, 0.48]);
    const a = pickDecorColour(plan, rng);
    const b = rng.chance(0.5) ? plan.palette.background : pickDecorColour(plan, rng, [a]);
    for (let i = 0; i < n; i++) {
      addDecor(plan, { type: 'circle', cx: r2(cx), cy: r2(cy), r: r2(R * (1 - i / n)) }, i % 2 ? b : a, 2 + i * 0.01, 'motif');
    }
  },

  'grid-dots'(plan, rng) {
    const g = plan.framework.grid;
    const r = Math.max(3, Math.min(g.colW, g.rowH) * rng.pick([0.06, 0.1]));
    const c0 = rng.int(0, Math.max(0, g.cols - 3)), cN = rng.int(2, Math.min(5, g.cols - c0));
    const rr0 = rng.int(0, Math.max(0, g.rows - 3)), rN = rng.int(2, Math.min(5, g.rows - rr0));
    const colour = pickDecorColour(plan, rng);
    for (let i = c0; i < c0 + cN; i++) for (let j = rr0; j < rr0 + rN; j++) {
      addDecor(plan, { type: 'circle', cx: g.xs[i], cy: g.ys[j], r: r2(r) }, colour, 3, 'motif');
    }
  },

  'stripe-run'(plan, rng) {
    const horiz = rng.chance(0.5);
    const n = rng.int(5, 11);
    const band = minDim(plan) * rng.pick([0.18, 0.26]);
    const g = plan.framework.grid;
    const pos = horiz ? rng.pick(gridLinesY(g)) : rng.pick(gridLinesX(g));
    const stripe = band / (2 * n - 1);
    const colour = pickDecorColour(plan, rng);
    for (let i = 0; i < n; i++) {
      const o = pos + i * 2 * stripe;
      const pts = horiz ? [[0, o], [plan.W, o], [plan.W, o + stripe], [0, o + stripe]] : [[o, 0], [o + stripe, 0], [o + stripe, plan.H], [o, plan.H]];
      addDecor(plan, { type: 'polygon', points: /** @type {any} */ (pts.map(([x, y]) => [r2(x), r2(y)])) }, colour, 1, 'motif');
    }
  },

  'cut-shape'(plan, rng) {
    // Cut-paper form: a few-vertex polygon with deliberate, slightly irregular edges (not a random blob).
    const [cx, cy] = rng.pick(focusPoints(plan));
    const R = minDim(plan) * rng.pick([0.14, 0.2, 0.28]);
    const n = rng.int(5, 8);
    const rot = rng.float(0, Math.PI * 2);
    /** @type {[number,number][]} */
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = rot + (Math.PI * 2 * i) / n + rng.float(-0.18, 0.18);
      const rr = R * rng.float(0.72, 1.05);
      pts.push([r2(cx + rr * Math.cos(a)), r2(cy + rr * Math.sin(a))]);
    }
    addDecor(plan, { type: 'polygon', points: pts }, pickDecorColour(plan, rng), 3, 'figure');
  },

  'silhouette-band'(plan, rng) {
    const y0 = plan.H * rng.pick([0.62, 0.7, 0.78]);
    const steps = rng.int(4, 8);
    const g = plan.framework.grid;
    const xs = [0, ...rng.shuffle(gridLinesX(g)).slice(0, steps - 1).sort((a, b) => a - b), plan.W];
    /** @type {[number,number][]} */
    const pts = [[0, plan.H]];
    for (let i = 0; i < xs.length - 1; i++) {
      const top = y0 - minDim(plan) * rng.pick([0, 0.04, 0.09, 0.15]);
      pts.push([r2(xs[i]), r2(top)], [r2(xs[i + 1]), r2(top)]);
    }
    pts.push([plan.W, plan.H]);
    addDecor(plan, { type: 'polygon', points: pts }, pickDecorColour(plan, rng), 1, 'field');
  },
};

/** Field rect helper used by strategies. @param {any} plan @param {import('./framework.js').Rect} r @param {string} colour @param {number} [z] */
export function addField(plan, r, colour, z = 0) {
  const rr = rect(r.x, r.y, r.w, r.h);
  return addDecor(plan, { type: 'polygon', points: [[rr.x, rr.y], [rr.x + rr.w, rr.y], [rr.x + rr.w, rr.y + rr.h], [rr.x, rr.y + rr.h]] }, colour, z, 'field');
}
