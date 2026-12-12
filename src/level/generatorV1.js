// @ts-check
// Game version 1 puzzle builders: varied shape vocabulary, rotated pieces, no start overlaps, sheared poster fields
// with a kinked rolling channel. Called from generator.js when opts.version >= 1.
// see docs/GENERATION_RULES.md § Version 1
import { objectPolygon } from '../rules/judge.js';
import { createLevelState } from '../game/levelState.js';
import { pointInPolygon } from '../core/geometry.js';
import { getColour } from '../colour/colourIndex.js';
import { GENERATION } from './difficulty.js';
import { piece, r2, splitLength, polyNearPoint, polysOverlap, buildPlatform, buildLive } from './generator.js';

const G = GENERATION;
/** Last build-failure line (diagnostics only). */
export const v1Diag = { counts: /** @type {Record<string, number>} */ ({}) };
const nope = (line) => { v1Diag.counts[line] = (v1Diag.counts[line] || 0) + 1; return null; };
const DEG = Math.PI / 180;
/** Longest/shortest dimension cap for movable pieces (Leis item 5: no single obvious long piece). */
export const V1_MAX_ASPECT = 5.5;
/** Text over a shape needs at least this WCAG contrast, or they may not overlap at the start (Leis item a). */
export const V1_TEXT_CONTRAST = 3;

/* ---------------- shape vocabulary ---------------- */

const centred = (pts) => {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
    const c = x0 * y1 - x1 * y0;
    a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
  }
  a /= 2; cx /= 6 * a; cy /= 6 * a;
  const out = pts.map(([x, y]) => [r2(x - cx), r2(y - cy)]);
  return a < 0 ? out.reverse() : out;
};
const poly = (pts) => ({ type: 'polygon', points: centred(pts) });
const arc = (R, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [R * Math.cos(a), R * Math.sin(a)]; });

export const SHAPES = {
  rect: (w, h) => poly([[0, 0], [w, 0], [w, h], [0, h]]),
  circle: (R) => ({ type: 'circle', r: r2(R) }),
  semicircle: (R) => poly(arc(R, Math.PI, 2 * Math.PI, 10)),
  quarter: (R) => poly([[0, 0], ...arc(R, 0, Math.PI / 2, 6)]),
  rightTri: (w, h) => poly([[0, 0], [w, h], [0, h]]),
  isoTri: (b, h) => poly([[0, h], [b, h], [b / 2, 0]]),
  scaleneTri: (b, h, apex) => poly([[0, h], [b, h], [b * apex, 0]]),
  trapezoid: (b, t, h) => poly([[0, h], [b, h], [(b + t) / 2, 0], [(b - t) / 2, 0]]),
};
const KINDS = ['rect', 'square', 'circle', 'semicircle', 'quarter', 'rightTri', 'isoTri', 'scaleneTri', 'trapezoid'];

/** A random vocabulary shape about `size` across, aspect at most 3. */
export function randomShape(rng, size, kinds = KINDS) {
  const k = kinds[rng.int(0, kinds.length - 1)];
  const asp = rng.float(1, 2.6);
  const w = size * Math.sqrt(asp), h = size / Math.sqrt(asp);
  switch (k) {
    case 'square': return { kind: k, shape: SHAPES.rect(size * 0.9, size * 0.9) };
    case 'circle': return { kind: k, shape: SHAPES.circle(size * 0.5) };
    case 'semicircle': return { kind: k, shape: SHAPES.semicircle(size * 0.62) };
    case 'quarter': return { kind: k, shape: SHAPES.quarter(size * 0.85) };
    case 'rightTri': return { kind: k, shape: SHAPES.rightTri(w * 1.1, h * 1.1) };
    case 'isoTri': return { kind: k, shape: SHAPES.isoTri(w * 1.1, h * rng.float(0.8, 1.6)) };
    case 'scaleneTri': return { kind: k, shape: SHAPES.scaleneTri(w * 1.15, h * 1.15, rng.float(0.15, 0.4)) };
    case 'trapezoid': return { kind: k, shape: SHAPES.trapezoid(w, w * rng.float(0.35, 0.7), h) };
    default: return { kind: 'rect', shape: SHAPES.rect(w, h) };
  }
}

/** Kind label of a shape (for variety statistics). */
export function shapeKind(shape) {
  if (shape.type === 'circle') return 'circle';
  const n = shape.points.length;
  if (n === 3) return 'triangle';
  if (n === 4) return 'quad';
  return n > 6 ? 'arc' : 'polygon';
}

/** {length, width} of a shape: width = minimum caliper width, length = extent across it. */
export function shapeDims(shape) {
  if (shape.type === 'circle') return { length: shape.r * 2, width: shape.r * 2 };
  const p = shape.points;
  let best = { length: 0, width: Infinity };
  for (let i = 0; i < p.length; i++) {
    const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    const ux = (bx - ax) / l, uy = (by - ay) / l;
    let w0 = Infinity, w1 = -Infinity, l0 = Infinity, l1 = -Infinity;
    for (const [x, y] of p) { const n = -uy * x + ux * y, t = ux * x + uy * y; w0 = Math.min(w0, n); w1 = Math.max(w1, n); l0 = Math.min(l0, t); l1 = Math.max(l1, t); }
    if (w1 - w0 < best.width) best = { width: w1 - w0, length: l1 - l0 };
  }
  return best;
}

/** Piece from a world polygon, expressed in a local frame rotated by `rot`. */
function polyPiece(colourId, world, rot, role, designRole) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < world.length; i++) {
    const [x0, y0] = world[i], [x1, y1] = world[(i + 1) % world.length];
    const c = x0 * y1 - x1 * y0; a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
  }
  a /= 2; cx /= 6 * a; cy /= 6 * a;
  const c = Math.cos(rot), s = Math.sin(rot);
  let pts = world.map(([x, y]) => { const dx = x - cx, dy = y - cy; return [r2(dx * c + dy * s), r2(-dx * s + dy * c)]; });
  if (a < 0) pts = pts.reverse();
  return piece(colourId, { type: 'polygon', points: pts }, cx, cy, rot, role, designRole);
}

const areaOf = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length]; a += x0 * y1 - x1 * y0; } return Math.abs(a) / 2; };

/** Clip a polygon to x in [x0, x1]. */
function clipX(p, x0, x1) {
  const cut = (pts, keep, xc) => {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ka = keep(a[0]), kb = keep(b[0]);
      if (ka) out.push(a);
      if (ka !== kb) { const t = (xc - a[0]) / (b[0] - a[0]); out.push([xc, a[1] + (b[1] - a[1]) * t]); }
    }
    return out;
  };
  return cut(cut(p, (x) => x >= x0, x0), (x) => x <= x1, x1);
}

/* ---------------- placement ---------------- */

const lum = (id) => getColour(id).rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
/** WCAG contrast ratio of two colour ids. */
export function contrastIds(a, b) { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); }

/** Text boxes a shape of colour `colourId` may not overlap at the start (low contrast against the text colour). */
export function lowContrastTextRects(texts, colourId, pad = 0) {
  const out = [];
  for (const t of texts || []) {
    if (!t.box || !t.colourId || !colourId) continue;
    let c;
    try { c = contrastIds(t.colourId, colourId); } catch { c = 21; }
    if (c < V1_TEXT_CONTRAST) out.push({ x0: t.box.x - pad, y0: t.box.y - pad, x1: t.box.x + t.box.w + pad, y1: t.box.y + t.box.h + pad });
  }
  return out;
}

const bboxPoly = (p) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, y0, x1, y1 }; };
const boxHit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const inflate = (p, d) => { const b = bboxPoly(p); const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2; return p.map(([x, y]) => { const l = Math.hypot(x - cx, y - cy) || 1; return [x + ((x - cx) / l) * d, y + ((y - cy) / l) * d]; }); };

/**
 * Start pose with no overlap with ANY object (or blocker polygon), clear of the ball, clear of low-contrast text,
 * preferring the composition's parking regions and free rotation clearance from same-colour pieces.
 */
export function parkPoseV1(rng, { F, ball, shape, rots, others, blockers = [], rects, texts, colourId, parking = [], spin = false, tries = 220, gap = 0 }) {
  const textRects = lowContrastTextRects(texts, colourId, 2);
  const placed = others.map((o) => { const p = objectPolygon(o); return { o, p, bb: bboxPoly(p) }; });
  const blk = blockers.map((p) => ({ p, bb: bboxPoly(p) }));
  let best = null;
  for (let t = 0; t < tries; t++) {
    const rot = rots[rng.int(0, rots.length - 1)];
    const local = objectPolygon({ shape }, { x: 0, y: 0, rot });
    const lb = bboxPoly(local);
    const ex0 = -lb.x0, ex1 = lb.x1, ey0 = -lb.y0, ey1 = lb.y1;
    if (ex0 + ex1 > F.w - 2 || ey0 + ey1 > F.h - 2) continue;
    let x, y;
    if (parking.length && rng.chance(0.6)) {
      const P = parking[rng.int(0, parking.length - 1)];
      x = rng.float(Math.max(F.x + ex0 + 1, P.x + ex0), Math.min(F.x + F.w - ex1 - 1, P.x + P.w - ex1));
      y = rng.float(Math.max(F.y + ey0 + 1, P.y + ey0), Math.min(F.y + F.h - ey1 - 1, P.y + P.h - ey1));
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    } else {
      x = rng.float(F.x + ex0 + 1, F.x + F.w - ex1 - 1); y = rng.float(F.y + ey0 + 1, F.y + F.h - ey1 - 1);
    }
    const p = local.map(([px, py]) => [px + x, py + y]);
    const pg = gap > 0 ? inflate(p, gap) : p;
    const bb = bboxPoly(pg);
    if (pointInPolygon([ball.x, ball.y], p) || polyNearPoint(p, ball, ball.r * 1.15)) continue;
    if (textRects.some((q) => boxHit(q, bb))) continue;
    if (placed.some((q) => boxHit(q.bb, bb) && polysOverlap(q.p, pg))) continue;
    if (blk.some((q) => boxHit(q.bb, bb) && polysOverlap(q.p, pg))) continue;
    if (spin) {
      const R = Math.max(...local.map(([px, py]) => Math.hypot(px, py))) + 1;
      const disc = { x0: x - R, y0: y - R, x1: x + R, y1: y + R };
      const circ = Array.from({ length: 16 }, (_, i) => [x + R * Math.cos((i * Math.PI) / 8), y + R * Math.sin((i * Math.PI) / 8)]);
      if (placed.some((q) => q.o.colourId === colourId && boxHit(q.bb, disc) && polysOverlap(q.p, circ))) continue;
    }
    const inPark = parking.some((P) => x > P.x && x < P.x + P.w && y > P.y && y < P.y + P.h);
    const score = (rects.some((q) => boxHit(q, bb)) ? 2 : 0) + (inPark ? 0 : 1);
    if (!best || score < best.score) best = { x: r2(x), y: r2(y), rot, score };
    if (score === 0) break;
  }
  return best;
}

/** Framework-aligned rotation choices: the composition's angles, their perpendiculars, and a few free angles. */
function frameworkRots(b, rng, n = 4) {
  const base = (b.plan.composition.gameplayRegions?.angles || []).filter((a) => Math.abs(a) > 0.05);
  const out = [];
  for (const a of base) out.push(a, a + Math.PI / 2);
  while (out.length < n) out.push(rng.float(-75, 75) * DEG);
  return out;
}

/** Place decoy / extra pieces from the vocabulary. */
function placeExtras(b, rng, ids, placed, { role, size, blockers = [], fixed = false }) {
  const out = [];
  for (const id of ids) {
    let ok = null;
    for (let t = 0; t < 4 && !ok; t++) {
      const s = randomShape(rng, b.r * rng.float(size[0], size[1]));
      const pose = parkPoseV1(rng, { F: b.F, ball: b.ball, shape: s.shape, rots: frameworkRots(b, rng), others: placed, blockers, rects: b.rects, texts: b.texts, colourId: id, parking: b.parking, gap: b.r * 0.12 });
      if (pose) ok = piece(id, s.shape, pose.x, pose.y, pose.rot, fixed ? 'fixed' : 'movable', role);
    }
    if (!ok) return nope(206);
    if (fixed) { ok.movable = false; ok.rotatable = false; ok.interactive = false; }
    out.push(ok);
    placed.push(ok);
  }
  return out;
}

/* ---------------- sheared band field ---------------- */

/**
 * Field of convex tiles in horizontal bands below fieldTop; each band is sheared (alternating) so columns slant.
 * A kinked channel (one parallelogram per band, continuous at band edges) runs from under the ball to the floor.
 * @returns {null|{ball:any, tiles:number[][][], tileRot:number[], channel:{poly:number[][], rot:number, band:number}[], widen:(i:number, e:number)=>number[][], seam:number}}
 */
function bandField(b, { fieldFrac, wpR, open = false, maxBands = 3 }) {
  const { F, r, floor, rects, rng, spec, texts } = b;
  const fieldH = Math.min(F.h - 3.2 * r, F.h * rng.float(fieldFrac[0], fieldFrac[1]));
  const fieldTop = floor - fieldH;
  const nb = fieldH > 15 * r && maxBands >= 3 ? 3 : 2;
  const fa = (b.plan.composition.gameplayRegions?.angles || []).map(Math.abs).find((a) => a > 0.66 && a < 0.84);
  const phi = fa ?? rng.float(38, 48) * DEG;
  const k = Math.tan(phi);
  const s0 = rng.chance(0.5) ? 1 : -1;
  const wp = r * rng.float(wpR[0], wpR[1]);
  const bw = wp * Math.sqrt(1 + k * k);
  const seam = r * rng.float(0.25, 0.45);
  const w = Array.from({ length: nb }, () => rng.float(0.8, 1.2));
  const ws = w.reduce((a, v) => a + v, 0);
  const yb = [fieldTop];
  for (let i = 0; i < nb; i++) yb.push(yb[i] + (fieldH * w[i]) / ws);
  yb[nb] = floor;
  const sg = (i) => s0 * (i % 2 ? -1 : 1);
  const lowText = (b.fieldColours || [b.fieldColour]).flatMap((c) => lowContrastTextRects(texts, c, r * 0.2));
  const chanPoly = (cl, i, e = 0) => {
    const ka = sg(i) * k, h = yb[i + 1] - yb[i];
    // The last band stops 1.5 short of the frame bottom so its piece's rounded pose stays inside the drag clamp.
    const t = i > 0 ? 0.2 : 0, bo = i < nb - 1 ? 0.2 : 1.5;
    const xa = (y) => cl - e + ka * (y - yb[i]);
    // A widened (e > 0) copy is offset vertically too: edges collinear with the channel tile can stall polygon clipping.
    const y0 = yb[i] + t + (e > 0 ? (i === 0 ? 0.15 : -0.1) : 0), y1 = yb[i + 1] - bo + (e > 0 ? 0.1 : 0);
    void h;
    return [[xa(y0), y0], [xa(y0) + bw + 2 * e, y0], [xa(y1) + bw + 2 * e, y1], [xa(y1), y1]];
  };
  // Channel position: inside the frame with margin, clear of protected zones and low-contrast text.
  const cands = [];
  const margin = 1.2 * r;
  for (let x = F.x + margin; x <= F.x + F.w - margin - bw; x += r * 0.25) {
    const cls = [x];
    for (let i = 0; i < nb; i++) cls.push(cls[i] + sg(i) * k * (yb[i + 1] - yb[i]));
    if (cls.some((c) => c < F.x + margin || c + bw > F.x + F.w - margin)) continue;
    const polys = cls.slice(0, nb).map((c, i) => chanPoly(c, i, r * 0.1));
    const ballBox = { x0: x + bw / 2 - 1.3 * r, y0: fieldTop - 2.3 * r, x1: x + bw / 2 + 1.3 * r, y1: fieldTop };
    const hit = (q) => polys.some((p) => boxHit(q, bboxPoly(p))) || boxHit(q, ballBox);
    if (rects.some(hit) || lowText.some(hit)) continue;
    cands.push(cls);
  }
  if (!cands.length) return nope(261);
  const cls = cands[rng.int(0, cands.length - 1)];
  const ball = { x: r2(cls[0] + bw / 2), y: r2(fieldTop - r), r };
  const channel = [];
  for (let i = 0; i < nb; i++) channel.push({ poly: chanPoly(cls[i], i), rot: -Math.atan(sg(i) * k), band: i, cl: cls[i] });
  // Tiles per band in sheared coordinates u = x - k_i (y - yb_i).
  const tiles = [], tileRot = [];
  const minTile = r * G.field.minTileR;
  const cols = spec.difficulty.columns || [4, 6];
  const targetW = F.w / rng.int(cols[0], cols[1]);
  const rv = rng.fork('void');
  for (let i = 0; i < nb; i++) {
    const ka = sg(i) * k, H = yb[i + 1] - yb[i];
    const umin = F.x - Math.max(0, ka * H) - 1, umax = F.x + F.w - Math.min(0, ka * H) + 1;
    const c0 = cls[i];
    const regions = [[umin, c0 - seam, -1], [c0 + bw + seam, umax, 1]];
    const yEnd = yb[i + 1] - (i < nb - 1 ? seam : 0);
    for (const [a, z, side] of regions) {
      if (z - a < r * 1.2) continue;
      const colsU = splitLength(rng, z - a, seam, Math.min(minTile, z - a), Math.max(minTile * 1.2, targetW), 0.45);
      const ordered = side < 0 ? colsU.slice().reverse() : colsU;
      ordered.forEach(([u0r, u1r], ci) => {
        const u0 = a + u0r, u1 = a + u1r;
        const rows = splitLength(rng, yEnd - yb[i], seam, Math.min(minTile, yEnd - yb[i]), minTile * rng.float(1.2, 2.4), 0.4);
        for (const [y0r, y1r] of rows) {
          const y0 = yb[i] + y0r, y1 = yb[i] + y1r;
          const X = (u, y) => u + ka * (y - yb[i]);
          const p = clipX([[X(u0, y0), y0], [X(u1, y0), y0], [X(u1, y1), y1], [X(u0, y1), y1]], F.x, F.x + F.w);
          if (p.length < 3 || areaOf(p) < 1.4 * r * r) { nope('t-area'); continue; }
          const d = shapeDims({ type: 'polygon', points: p });
          if (d.width < 0.9 * r || d.length / d.width > V1_MAX_ASPECT) { nope('t-shape'); continue; }
          const bb = bboxPoly(p);
          if (rects.some((q) => boxHit(q, bb))) { nope('t-rect'); continue; }
          if (lowText.some((q) => boxHit(q, bb))) { nope('t-text'); continue; }
          if (ci > 0 && rv.chance(0.22)) { nope('t-void'); continue; }
          nope('t-kept');
          tiles.push(p.map(([x, y]) => [r2(x), r2(y)]));
          tileRot.push(-Math.atan(ka));
        }
      });
    }
  }
  void open;
  return { ball, tiles, tileRot, channel, seam, widen: (i, e) => chanPoly(cls[i], i, e), nb, k, bw, wp, fieldTop };
}

/* ---------------- builders ---------------- */

/** Replay drag steps from base transforms the way the runtime constrains them; the end transforms, or null if a step is blocked. */
function stepsLand(level, steps, base = null) {
  const st = createLevelState(level, base ? { transforms: base } : null);
  for (const s of steps) {
    if (Math.abs(s.rot - st.get(s.objectId).rot) > 1e-6) {
      st.begin('rotate', [s.objectId]);
      st.setLive(s.objectId, st.constrainRotation(s.objectId, s.rot));
      st.commit();
    }
    st.begin('move', [s.objectId]);
    const q = st.constrain(s.objectId, s.x, s.y, st.get(s.objectId).rot);
    st.setLive(s.objectId, { ...q, rot: st.get(s.objectId).rot });
    st.commit();
    const g = st.get(s.objectId);
    if (Math.hypot(g.x - s.x, g.y - s.y) > 1.2 || Math.abs(g.rot - s.rot) > 0.01) return null;
  }
  return st.snapshot();
}

/** Drag routes the runtime accepts: greedily move whichever remaining piece has a clear route (around the ball, L-shapes, direct, over the top). */
function routeAllV1(b, objects, pieces, steps) {
  const level = { version: 1, collisionMode: 'byColour', frame: b.F, ball: b.ball, objects };
  const out = [];
  const left = pieces.slice();
  let base = null;
  while (left.length) {
    let done = -1;
    for (let i = 0; i < left.length && done < 0; i++) {
      for (const c of routeCands(b, left[i], steps)) {
        const end = stepsLand(level, c, base);
        if (end) { out.push(...c); base = end; done = i; break; }
      }
    }
    if (done < 0) return null;
    left.splice(done, 1);
  }
  return out;
}

function routeCands(b, p, steps) {
  const own = steps.filter((s) => s.objectId === p.id);
  const to = own[own.length - 1];
  const from = { x: p.x, y: p.y, rot: p.rot };
  const fin = { objectId: p.id, x: to.x, y: to.y, rot: to.rot };
  const at = (x, y, rot) => ({ objectId: p.id, x: r2(x), y: r2(y), rot });
  const cands = [own, [...routeSteps(p, from, to, b, true), fin], [fin],
    [at(to.x, from.y, to.rot), fin], [at(from.x, to.y, to.rot), fin],
    [at(to.x, from.y, from.rot), at(to.x, to.y, from.rot), fin], [at(from.x, to.y, from.rot), at(to.x, to.y, from.rot), fin]];
  for (const rot of [from.rot, to.rot]) {
    const top = b.F.y - bboxPoly(objectPolygon(p, { x: 0, y: 0, rot })).y0 + 1;
    cands.push([at(from.x, top, rot), at(to.x, top, rot), at(to.x, to.y, rot), fin]);
  }
  return cands;
}

/** [xmin, xmax] where the horizontal line y crosses a convex polygon, or null. */
function spanAt(poly, y) {
  const xs = [];
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    if ((ay - y) * (by - y) > 0 || ay === by) continue;
    xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
  }
  return xs.length >= 2 ? [Math.min(...xs), Math.max(...xs)] : null;
}

/**
 * Drag route as player gestures that never sweep through the ball start: (turn and) slide sideways clear of the ball
 * column, then vertically, then horizontally onto the target. outward=true reverses it (leave sideways first, then up).
 */
function routeSteps(p, from, to, b, outward = false) {
  const { F, ball, r } = b;
  const bb = bboxPoly(objectPolygon(p, { x: 0, y: 0, rot: to.rot }));
  const ext = Math.max(-bb.x0, bb.x1);
  const ref = outward ? to : from;
  const lo = F.x + ext + 1, hi = F.x + F.w - ext - 1;
  const clearL = ball.x - ext - r - 4, clearR = ball.x + ext + r + 4;
  // Pass the ball on the piece's own side unless the frame edge leaves no room there.
  let side = ref.x < ball.x ? -1 : 1;
  if (side < 0 && clearL < lo) side = 1;
  else if (side > 0 && clearR > hi) side = -1;
  let wx = side < 0 ? Math.min(ref.x, clearL) : Math.max(ref.x, clearR);
  wx = r2(Math.min(hi, Math.max(lo, wx)));
  const id = p.id;
  if (outward) return [{ objectId: id, x: wx, y: r2(from.y), rot: from.rot }, { objectId: id, x: wx, y: r2(to.y), rot: from.rot }, { objectId: id, x: r2(to.x), y: r2(to.y), rot: from.rot }];
  return [{ objectId: id, x: wx, y: r2(from.y), rot: to.rot }, { objectId: id, x: wx, y: r2(to.y), rot: to.rot }, { objectId: id, x: r2(to.x), y: r2(to.y), rot: to.rot }];
}

/** Protected rects for ver 1: controls, swatch and small text always; large text only blocks low-contrast shapes (lowContrastTextRects). */
function rectsV1(plan, pad) {
  const out = [];
  for (const z of plan.composition.zones.protected) {
    if (z.source === 'ball') continue;
    if (z.source.startsWith('text:') && !['text:fine', 'text:level'].includes(z.source)) continue;
    const bb = bboxPoly(z.poly);
    out.push({ x0: bb.x0 - pad, y0: bb.y0 - pad, x1: bb.x1 + pad, y1: bb.y1 + pad });
  }
  return out;
}

const ctxV1 = (b) => ({
  ...b,
  rects: rectsV1(b.plan, b.r * G.field.protectPadR),
  texts: b.plan.composition.textSlots,
  parking: (b.plan.composition.gameplayRegions?.parking || []),
});

/** Mix-field families (5-20, 30+): sheared poster field, kinked channel of colour A, one ingredient piece per band and colour. */
export function buildFieldV1(family, b0) {
  const b = ctxV1(b0);
  const { r, rng, cplan, spec } = b;
  const A = /** @type {string} */ (cplan.field);
  b.fieldColour = A;
  const wpR = spec.level >= 30 ? [2.45, 2.65] : [2.5, 2.8];
  const mixN0 = family === 'field-mixN';
  const bf = bandField(b, { fieldFrac: mixN0 ? [0.42, 0.52] : [0.48, 0.6], wpR, maxBands: mixN0 ? 2 : 3 });
  if (!bf) return nope(321);
  b.ball = bf.ball;
  const objects = [];
  // Channel tiles first (the band-0 tile sits under the ball).
  const chanObjs = bf.channel.map((c) => polyPiece(A, c.poly, c.rot, 'movable', 'channel'));
  objects.push(...chanObjs);
  bf.tiles.forEach((p, i) => objects.push(polyPiece(A, p, bf.tileRot[i], 'movable', 'field')));
  if (objects.length < 6) return nope(328);
  // Ingredient pieces: each band covered by every recipe colour it needs.
  const e = bf.seam * 0.8;
  /** @type {{band:number, colour:string}[]} */
  const need = [];
  const ids = cplan.bars;
  const mixN = family === 'field-mixN';
  for (let i = 0; i < bf.nb; i++) {
    if (mixN) for (const c of ids) need.push({ band: i, colour: c });
    else if (family === 'field-pairs' || family === 'field-palette') need.push({ band: i, colour: ids[i % ids.length] });
    else need.push({ band: i, colour: ids[0] });
  }
  if ((family === 'field-pairs' || family === 'field-palette') && bf.nb < 2) return nope(340);
  const rotReq = spec.require.rotation === 'always' || (spec.require.rotation === 'some' && rng.chance(0.5));
  const pieces = [];
  const steps = [];
  const placed = objects.slice();
  // Bottom band first so a placed piece never sits on a later piece's straight drag path.
  const order = need.slice().sort((p, q) => q.band - p.band);
  const solved = [];
  for (const n of order) {
    const c = bf.channel[n.band];
    const p = polyPiece(n.colour, bf.widen(n.band, e), c.rot, 'movable', 'ingredient');
    const target = { x: p.x, y: p.y, rot: p.rot };
    const off = rotReq ? (rng.chance(0.5) ? 1 : -1) * rng.float(55, 120) * DEG : 0;
    let rots = rotReq ? [c.rot + off, c.rot - off] : [c.rot];
    if (rotReq && mixN) {
      // mixN: park lying flat (short vertical extent), so unrotated pieces cannot span a band and open field tiles.
      const tp = objectPolygon(p, target), hb = bboxPoly(tp).y1 - bboxPoly(tp).y0;
      const ext = [];
      for (let d = 40; d <= 140; d += 5) for (const sg of [1, -1]) {
        const rr = c.rot + sg * d * DEG, q = bboxPoly(objectPolygon(p, { x: 0, y: 0, rot: rr }));
        ext.push({ rr, h: q.y1 - q.y0 });
      }
      const hMin = Math.min(...ext.map((x) => x.h));
      if (hMin > hb * 0.85) return nope('mixN-flat');
      const flat = ext.filter((x) => x.h <= Math.max(hb * 0.72, hMin * 1.08)).map((x) => x.rr);
      rots = flat;
    }
    const pose = parkPoseV1(rng, { F: b.F, ball: b.ball, shape: p.shape, rots, others: placed, blockers: solved, rects: b.rects, texts: b.texts, colourId: n.colour, parking: b.parking, spin: rotReq, gap: r * 0.1, tries: mixN ? 500 : 260 });
    if (!pose) return nope(355);
    Object.assign(p, { x: pose.x, y: pose.y, rot: Math.round(pose.rot * 1e4) / 1e4 });
    pieces.push(p);
    placed.push(p);
    solved.push(objectPolygon(p, target));
    steps.push(...routeSteps(p, pose, target, b));
  }
  const decoyObjs = placeExtras(b, rng.fork('decoys'), cplan.decoys, placed, { role: 'decoy', size: [1.6, 3.2], blockers: solved });
  if (!decoyObjs) return nope(363);
  // Routes are checked with the runtime's drag rules; decoys that block every route are dropped (pieces keep priority).
  let routed = routeAllV1(b, [...objects, ...pieces, ...decoyObjs], pieces, steps);
  let kept = decoyObjs;
  if (!routed && decoyObjs.length) { kept = []; routed = routeAllV1(b, [...objects, ...pieces], pieces, steps); }
  if (!routed) return nope('route');
  objects.push(...pieces, ...kept);
  steps.length = 0;
  steps.push(...routed);
  const byColour = new Map();
  for (const p of pieces) { if (!byColour.has(p.colourId)) byColour.set(p.colourId, []); byColour.get(p.colourId).push(p.id); }
  const groups = family === 'field-mix' ? [pieces.map((p) => p.id)] : [...byColour.values()];
  return {
    ball: b.ball, objects, collisionMode: 'byColour', steps, actions: [],
    requirements: {
      noPlainWin: true, groups, rotationIds: rotReq ? pieces.map((p) => p.id) : [], perturb: { x: 0.15, y: 0, rot: 0 },
      rotationAlways: spec.require.rotation === 'always', paletteTwo: family === 'field-palette', roll: true,
    },
    meta: { v1: 'band-field', bands: bf.nb, shearDeg: Math.round((Math.atan(bf.k) / DEG) * 10) / 10, channel: bf.channel.map((c) => c.poly) },
  };
}

/** Level 1: the ball rests in a V of two bars; moving one away lets it roll down the other. */
export function buildTrapV1(b0) {
  const b = ctxV1(b0);
  const { F, r, floor, rects, rng, cplan } = b;
  const A = /** @type {string} */ (cplan.field);
  const th = r * rng.float(1.0, 1.15);
  const L = Math.min(th * 5.2, r * rng.float(4.6, 5.6));
  const ang = rng.float(26, 34) * DEG;
  const gap = r * 0.9;
  const half = gap / 2 + (L / 2) * Math.cos(ang);
  const span = half + L * 0.6;
  const xs = [];
  for (let x = F.x + span + r; x <= F.x + F.w - span - r; x += r * 0.5) if (!rects.some((q) => boxHit(q, { x0: x - span, y0: F.y, x1: x + span, y1: F.y + F.h * 0.6 }))) xs.push(x);
  if (!xs.length) return nope(391);
  const cx = xs[rng.int(0, xs.length - 1)];
  const vy = F.y + F.h * rng.float(0.3, 0.42);
  const cyBar = vy - (L / 2) * Math.sin(ang);
  const shape = SHAPES.rect(L, th);
  const left = piece(A, shape, cx - half, cyBar, ang, 'movable', 'trap');
  const right = piece(A, shape, cx + half, cyBar, -ang, 'movable', 'trap');
  // The ball lands on the upper half of one bar and rolls into the V; moving the other bar lets it roll right off.
  const keepLeft = rng.chance(0.5);
  const sd = keepLeft ? -1 : 1;
  b.ball = { x: r2(cx + sd * (half + L * 0.18)), y: r2(F.y + r * 1.3), r };
  const objects = [left, right];
  const fall = [[cx - span - r, F.y], [cx + span + r, F.y], [cx + span + r, floor], [cx - span - r, floor]];
  const extras = placeExtras(b, rng.fork('extra'), rng.chance(0.5) ? [A, A] : [A], objects.slice(), { role: 'extra', size: [1.5, 2.6], blockers: [fall] });
  if (extras) objects.push(...extras);
  const mover = keepLeft ? right : left;
  const tx = cx - sd * (half + r * 1.4);
  const ty = Math.max(F.y + (L / 2) * Math.sin(ang) + th, cyBar - r * 2.6);
  if (tx - L / 2 < F.x || tx + L / 2 > F.x + F.w) return nope(406);
  const steps = [{ objectId: mover.id, x: r2(tx), y: r2(ty), rot: mover.rot }];
  return { ball: b.ball, objects, collisionMode: 'allSolid', steps, actions: [], requirements: { noPlainWin: false, groups: [], rotationIds: [], roll: true }, meta: { v1: 'v-trap', cx } };
}

/** Levels 2-4: lids over an open kinked channel through a sheared field; the ball rolls down the channel once cleared. */
export function buildLidsV1(b0) {
  const b = ctxV1(b0);
  const { r, rng, cplan, spec } = b;
  const rotate = spec.level >= 3;
  b.fieldColour = cplan.others[0];
  b.fieldColours = cplan.others;
  const bf = bandField(b, { fieldFrac: [0.5, 0.62], wpR: [2.7, 3.0], open: true });
  if (!bf) return nope(419);
  const th = r * rng.float(0.9, 1.05);
  const objects = bf.tiles.map((p, i) => polyPiece(cplan.others[i % cplan.others.length], p, bf.tileRot[i], 'movable', 'field'));
  if (objects.length < 6) return nope(422);
  const c0 = bf.channel[0];
  const lidLen = Math.min(th * 5.3, bf.bw + r * 1.3);
  if (lidLen < bf.bw + r * 0.6) return nope(425);
  const lx = bf.channel[0].cl + bf.bw / 2;
  const ly = bf.fieldTop - th / 2 - 0.6;
  const ball = { x: r2(lx), y: r2(ly - th / 2 - r - 0.4), r };
  b.ball = ball;
  const lids = [];
  const col1 = cplan.lids[0];
  const lid1 = piece(col1, SHAPES.rect(lidLen, th), lx, ly, 0, 'movable', 'lid');
  lids.push(lid1);
  objects.push(lid1);
  const cs = th * 1.2;
  for (const side of [-1, 1]) objects.push(piece(col1, SHAPES.rect(cs, cs), lx + side * (lidLen / 2 + cs / 2 + 0.6), bf.fieldTop - cs / 2 - 0.6, 0, 'movable', 'collar'));
  if (cplan.lids.length > 1) {
    // Second lid: across the channel at the first band edge, short enough to sit inside the channel.
    const c1 = bf.channel[1];
    const yk = c1.poly[0][1] + th / 2 + 1;
    // The channel is sheared: the lid must fit the span common to its top and bottom edges.
    const s0 = spanAt(c1.poly, yk - th / 2), s1 = spanAt(c1.poly, yk + th / 2);
    if (!s0 || !s1) return nope(442);
    const x0 = Math.max(s0[0], s1[0]) + 0.8, x1 = Math.min(s0[1], s1[1]) - 0.8, len = x1 - x0;
    if (len < 2.3 * r) return nope(442);
    const lid2 = piece(cplan.lids[1], SHAPES.rect(len, th), (x0 + x1) / 2, yk, 0, 'movable', 'lid');
    lids.push(lid2);
    objects.push(lid2);
  }
  for (const o of objects.filter((x) => x.designRole === 'lid' || x.designRole === 'collar')) {
    const bb = bboxPoly(objectPolygon(o));
    if (lowContrastTextRects(b.texts, o.colourId, r * 0.1).some((q) => boxHit(q, bb))) return nope('lid-text');
  }
  // Solution: lower each lid into the field, slide it clear of the channel, park it in the open top area (turned on 3-4).
  const steps = [];
  const placedEnds = [];
  for (const lid of lids) {
    const down = lid === lid1 ? { x: lx, y: ly + th * 2.2 } : { x: lid.x, y: lid.y };
    const pose = parkPoseV1(rng, { F: b.F, ball, shape: lid.shape, rots: rotate ? frameworkRots(b, rng).filter((a) => Math.abs(Math.sin(a)) > 0.15) : [0], others: objects.filter((o) => o !== lid), blockers: [...bf.channel.map((c) => bf.widen(c.band, r * 0.4)), ...placedEnds], rects: b.rects, texts: b.texts, colourId: lid.colourId, parking: b.parking, gap: r * 0.15, spin: rotate });
    if (!pose) return nope(453);
    if (lid === lid1) steps.push({ objectId: lid.id, x: down.x, y: down.y, rot: 0 });
    steps.push(...routeSteps(lid, { x: down.x, y: down.y, rot: 0 }, { x: pose.x, y: pose.y, rot: 0 }, b, true));
    if (rotate) steps.push({ objectId: lid.id, x: pose.x, y: pose.y, rot: Math.round(pose.rot * 1e4) / 1e4 });
    placedEnds.push(objectPolygon(lid, { x: pose.x, y: pose.y, rot: rotate ? pose.rot : 0 }));
  }
  void c0;
  return {
    ball, objects, collisionMode: 'allSolid', steps, actions: [],
    requirements: { noPlainWin: false, groups: [], rotationIds: [], rotationNatural: rotate, roll: true },
    meta: { v1: 'lid-channel', channel: bf.channel.map((c) => c.poly) },
  };
}

/** Level 0: self-winning title poster; the ball rolls off a tilted wedge or bar; decor pieces from the vocabulary. */
export function buildTitleV1(b0) {
  const b = ctxV1(b0);
  const { F, r, rects, rng, cplan } = b;
  const ids = cplan.fixed;
  const L = r * rng.float(5, 6.5), th = r * rng.float(1.1, 1.5);
  const ang = rng.float(20, 30) * DEG * (rng.chance(0.5) ? 1 : -1);
  const xs = [];
  for (let x = F.x + L; x <= F.x + F.w - L; x += r) if (!rects.some((q) => boxHit(q, { x0: x - L * 0.7, y0: F.y, x1: x + L * 0.7, y1: F.y + F.h * 0.7 }))) xs.push(x);
  if (!xs.length) return nope(476);
  const bx = xs[rng.int(0, xs.length - 1)];
  b.ball = { x: bx, y: F.y + r * 1.6, r };
  const by = F.y + F.h * rng.float(0.3, 0.5);
  const offset = (L / 4) * Math.sign(ang);
  const wedge = rng.chance(0.5);
  const shape = wedge ? SHAPES.trapezoid(L, L * 0.86, th) : SHAPES.rect(L, th);
  const bar = piece(ids[0], shape, bx + offset, by, ang, 'fixed', 'ramp');
  const objects = [bar];
  const fallX = bx + Math.sign(ang) * (L * 0.75);
  const lane = [[Math.min(bx, fallX) - L * 0.4, F.y], [Math.max(bx, fallX) + L * 0.4, F.y], [Math.max(bx, fallX) + L * 0.4, F.y + F.h], [Math.min(bx, fallX) - L * 0.4, F.y + F.h]];
  const want = 2 + (ids.length > 2 ? 1 : 0) + rng.int(0, 1);
  const cols = Array.from({ length: want }, (_, i) => ids[(i + 1) % ids.length]);
  const extras = placeExtras(b, rng.fork('decor'), cols, objects.slice(), { role: 'decor', size: [1.6, 3.6], blockers: [lane], fixed: true });
  if (!extras) return nope(490);
  objects.push(...extras);
  for (const o of objects) { o.movable = false; o.rotatable = false; o.interactive = false; }
  return { ball: b.ball, objects, collisionMode: 'allSolid', steps: [], actions: [], requirements: { selfWin: true, touchId: bar.id, groups: [], rotationIds: [], roll: true }, meta: { v1: 'title' } };
}

/** Platform (21-25), version 1: the v0 cup design with split, thicker bars, vocabulary decoys and no start overlaps. */
export function buildPlatformV1(b0) {
  const b = ctxV1(b0);
  const z = buildPlatform({ ...b, v1: true });
  if (!z) return nope(500);
  b.ball = z.ball;
  // Split each bar in two at different points so no single long piece is the answer; the P1∩P2 platform stays continuous.
  const rng = b.rng.fork('split');
  const bars = z.objects.filter((o) => o.designRole === 'platform');
  const rest = z.objects.filter((o) => o.designRole !== 'platform' && o.designRole !== 'decoy');
  const { x: pcx, y: pcy, rot: ang } = z.meta.platform;
  const pts = bars[0].shape.points;
  const L = Math.max(...pts.map(([x]) => x)) * 2, th = Math.max(...pts.map(([, y]) => y)) * 2;
  const gapU = 0.6;
  const ux = Math.cos(ang), uy = Math.sin(ang);
  const placed = rest.slice();
  const halves = [], steps = [], solved = [];
  const fs = [rng.float(0.36, 0.46), rng.float(0.54, 0.64)];
  bars.forEach((bar, bi) => {
    const f = fs[bi];
    const segs = [[-L / 2, -L / 2 + L * f - gapU / 2], [-L / 2 + L * f + gapU / 2, L / 2]];
    for (const [a, c] of segs) {
      const p = piece(bar.colourId, SHAPES.rect(c - a, th), 0, 0, 0, 'movable', 'platform');
      const m = (a + c) / 2;
      halves.push({ p, target: { x: r2(pcx + ux * m), y: r2(pcy + uy * m), rot: ang } });
    }
  });
  for (const h of halves) {
    const pose = parkPoseV1(rng, { F: b.F, ball: b.ball, shape: h.p.shape, rots: [0], others: placed, blockers: solved, rects: b.rects, texts: b.texts, colourId: h.p.colourId, parking: b.parking, spin: true, gap: b.r * 0.1 });
    if (!pose) return nope(525);
    Object.assign(h.p, { x: pose.x, y: pose.y, rot: 0 });
    placed.push(h.p);
    solved.push(objectPolygon(h.p, h.target));
    steps.push({ objectId: h.p.id, ...h.target });
  }
  const g1 = halves.slice(0, 2).map((h) => h.p.id), g2 = halves.slice(2).map((h) => h.p.id);
  z.objects = [...rest, ...halves.map((h) => h.p), ...z.objects.filter((o) => o.designRole === 'decoy')];
  z.steps = steps;
  z.requirements = { ...z.requirements, groups: [g1, g2], rotationIds: [...g1, ...g2] };
  return finishFixedV1(b, z);
}

/** Live (26-29), version 1: thicker deflector, vocabulary decoys, no start overlaps. */
export function buildLiveV1(b0) {
  const b = ctxV1(b0);
  const z = buildLive({ ...b, v1: true });
  if (!z) return nope(542);
  return finishFixedV1(b, z);
}

/** Replace v0 square decoys with vocabulary shapes placed without overlaps; reject layouts that still overlap. */
function finishFixedV1(b, z) {
  b.ball = z.ball;
  const rng = b.rng.fork('v1decoys');
  const keep = z.objects.filter((o) => o.designRole !== 'decoy');
  const decoyIds = z.objects.filter((o) => o.designRole === 'decoy').map((o) => o.colourId);
  const route = z.steps.map((s) => { const o = z.objects.find((q) => q.id === s.objectId); return objectPolygon(o, s); });
  const extras = placeExtras(b, rng, decoyIds, keep.slice(), { role: 'decoy', size: [1.4, 2.6], blockers: route });
  if (!extras) return nope(554);
  z.objects = [...keep, ...extras];
  const polys = z.objects.map((o) => objectPolygon(o));
  for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) if (polysOverlap(polys[i], polys[j])) return nope(557);
  z.requirements = { ...z.requirements, roll: true };
  // The live deflector must span cup B as a sloped lid, so it keeps its v0 length (documented exception to the aspect cap).
  if (z.requirements.liveId) z.requirements.longOk = [z.requirements.liveId];
  return z;
}
