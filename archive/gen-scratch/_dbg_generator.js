// @ts-check
// Constructive level generator (prompt v2 rev04 §5, §6.1): LevelData v2, deterministic from (sessionSeed, level).
// see docs/GENERATION_RULES.md
import { createRng, deriveSeed } from '../core/rng.js';
import { generatePalette, defaultIngredientPool } from '../colour/palette.js';
import { deltaEIds } from '../colour/colourIndex.js';
import { makeCopyHook, posterTextFns } from '../text/posterText.js';
import { classifySet, objectPolygon } from '../rules/judge.js';
import { pointInPolygon } from '../core/geometry.js';
import { specFor, difficultyFor, GENERATION } from './difficulty.js';
import { planPoster } from './posterPlan.js';
import { validateLevel } from './validator.js';
import RECIPES from '../data/recipes.json' with { type: 'json' };

const G = GENERATION;
const DEG = Math.PI / 180;
const BALL_EPS = 0.04;
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * @param {string|{sessionSeed:string, level:number, poster?:{orientation?:string}, orientation?:string, lang?:string}} a
 * @param {number} [b] level (0-based)
 * @param {{orientation?:'landscape'|'portrait', lang?:string, validate?:boolean, maxAttempts?:number}} [c]
 */
export function generateLevel(a, b, c = {}) {
  const o = typeof a === 'object' ? { ...a, orientation: a.orientation ?? a.poster?.orientation } : { sessionSeed: a, level: b, ...c };
  const level = /** @type {number} */ (o.level);
  const sessionSeed = String(o.sessionSeed);
  const spec = specFor(level);
  const seed = deriveSeed(sessionSeed, 'level', String(level));
  const rng = createRng(seed);
  const orientation = /** @type {'landscape'|'portrait'} */ (o.orientation === 'portrait' ? 'portrait' : 'landscape');
  const lang = o.lang ?? 'en';
  const t0 = Date.now();
  const attempts = o.maxAttempts ?? 24;
  const log = [];
  for (let k = 0; k < attempts; k++) {
    const r = rng.fork(`a${k}`);
    const family = pickFamily(spec, r.fork('family'));
    const cplan = colourPlan(family, spec, r.fork('colours'));
    if (!cplan) { log.push(`${k}:${family}:colours`); continue; }
    const plan = planPoster({
      sessionSeed, level, orientation, lang, rng: r.fork('poster'), maxAttempts: 2, candidates: k < 6 ? 3 : 5,
      palette: () => cplan.palette,
      textsFor: (rr, { style }) => textsFor(rr, { sessionSeed, level, lang, spec, cplan, style }),
      gameplay: { swatch: level >= 5 },
    });
    if (!plan) { log.push(`${k}:${family}:poster`); continue; }
    for (let p = 0; p < G.attempts.puzzlesPerComposition; p++) {
      const rp = r.fork(`p${p}`);
      const puzzle = buildPuzzle(family, { spec, plan, cplan, rng: rp });
      if (!puzzle) { log.push(`${k}.${p}:${family}:build`); continue; }
      const data = assemble({ spec, plan, cplan, puzzle, family, level, seed, sessionSeed, lang });
      if (o.validate === false) return data;
      const v = validateLevel(data, { rng: rp.fork('validate') });
      if (v.ok) {
        data.validation = { ...v, attempts: k + 1, totalMs: Date.now() - t0 };
        return data;
      }
      log.push(`${k}.${p}:${family}:${v.reasons[0]}`);
    }
  }
  throw new Error(`generateLevel(${level}): no valid level in ${attempts} attempts [${log.slice(-6).join(' | ')}]`);
}

/** Family for this level: the row's family or a weighted pick from its pool. */
function pickFamily(spec, rng) {
  if (!spec.familyPool) return spec.family;
  const entries = Object.entries(spec.familyPool);
  return rng.weighted(entries, ([, w]) => /** @type {number} */ (w))[0];
}

/* ---------------- colour plans ---------------- */

const POOL = defaultIngredientPool();
const MIN_DE = RECIPES.minIngredientDeltaE;

/** Passability check of every colour subset against the intended rule. */
function guardColours(level, ids, isPassableIntended) {
  const n = ids.length;
  for (let m = 1; m < 1 << n; m++) {
    const sub = ids.filter((_, i) => m & (1 << i));
    const pass = classifySet(level, sub, 'byColour') === 'passable';
    if (pass !== isPassableIntended(sub)) return false;
  }
  return true;
}

const containsAll = (sub, req) => req.every((x) => sub.includes(x));

function decoysFor(rng, avoid, count) {
  const out = [];
  for (const id of rng.shuffle(POOL.slice())) {
    if (out.length >= count) break;
    if ([...avoid, ...out].every((x) => deltaEIds(x, id) >= MIN_DE)) out.push(id);
  }
  return out.length === count ? out : null;
}

/** Decoy count range so total colours sit inside the table range. */
function decoyRange(spec, base) {
  const dmax = Math.min(spec.require.decoys[1], spec.colours[1] - base);
  const dmin = Math.max(spec.require.decoys[0], spec.colours[0] - base);
  return dmin <= dmax ? [dmin, dmax] : null;
}

/**
 * Colours and roles per family, plus a palette that passes the distinctness rules.
 * @returns {null|{geometry:string[], field?:string, bars:string[], decoys:string[], fixed:string[], targetIds:string[], targetKind:'colour'|'palette'|'none',
 *   recipeSets:string[][], palette:any, mixN?:number, extra?:any}}
 */
function colourPlan(family, spec, rng) {
  for (let t = 0; t < 14; t++) {
    const r = rng.fork(`c${t}`);
    const c = rawPlan(family, spec, r);
    if (!c) continue;
    const pal = (() => {
      try {
        return generatePalette(r.fork('palette'), { activeCount: Math.max(2, c.geometry.length), requiredIds: c.geometry, targetId: c.targetIds[0] ?? null, targetInActive: false, attempts: 10 });
      } catch { { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[120]=(globalThis.__nulls[120]||0)+1; return null; } }
    })();
    if (!pal || !c.geometry.every((id) => pal.active.includes(id))) continue;
    const bg = pal.background;
    if ([...c.geometry, ...c.targetIds].includes(bg)) continue;
    if (c.geometry.some((id) => deltaEIds(id, bg) < MIN_DE) || c.targetIds.some((id) => deltaEIds(id, bg) < 15)) continue;
    const probe = { background: bg, collisionMode: spec.collisionMode, target: { colourIds: c.targetIds } };
    if (spec.collisionMode === 'byColour' && !guardColours(probe, c.geometry, c.passRule)) continue;
    const palette = { ...pal, target: c.targetIds[0] ?? pal.target ?? null, targetIds: c.targetIds };
    return { ...c, palette };
  }
  { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[131]=(globalThis.__nulls[131]||0)+1; return null; }
}

function rawPlan(family, spec, rng) {
  const pick = (rows) => rows[rng.int(0, rows.length - 1)];
  const withDecoys = (base, used) => {
    const dr = decoyRange(spec, base);
    if (!dr) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[138]=(globalThis.__nulls[138]||0)+1; return null; }
    return decoysFor(rng.fork('decoys'), used, rng.int(dr[0], dr[1]));
  };
  if (family === 'title') {
    const k = rng.int(2, 4);
    const ids = decoysFor(rng, [], k);
    return ids && { geometry: ids, bars: [], decoys: [], fixed: ids, targetIds: [], targetKind: 'none', recipeSets: [], passRule: () => false };
  }
  if (family === 'clear-trap') {
    const ids = decoysFor(rng, [], 1);
    return ids && { geometry: ids, field: ids[0], bars: [], decoys: [], fixed: [], targetIds: [], targetKind: 'none', recipeSets: [], passRule: () => false };
  }
  if (family === 'field-clear') {
    const n = spec.level === 2 ? 2 : spec.level === 4 ? 3 : rng.int(spec.colours[0], spec.colours[1]);
    const ids = decoysFor(rng, [], n);
    if (!ids) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[153]=(globalThis.__nulls[153]||0)+1; return null; }
    const lids = spec.level === 4 ? ids.slice(0, 2) : ids.slice(0, 1);
    const others = ids.filter((x) => !lids.includes(x));
    return { geometry: ids, field: others[0], lids, others, bars: [], decoys: [], fixed: [], targetIds: [], targetKind: 'none', recipeSets: [], passRule: () => false };
  }
  if (family === 'field-mix' || (family === 'field-mixN' && false)) {
    const [x, y, T] = pick(RECIPES.pairs);
    const [A, B] = rng.chance(0.5) ? [x, y] : [y, x];
    const decoys = withDecoys(2, [A, B, T]);
    if (!decoys) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[162]=(globalThis.__nulls[162]||0)+1; return null; }
    const rs = [[A, B]];
    return { geometry: [A, B, ...decoys], field: A, bars: [B], decoys, fixed: [], targetIds: [T], targetKind: 'colour', recipeSets: rs, passRule: (s) => rs.some((q) => containsAll(s, q)) };
  }
  if (family === 'field-pairs') {
    const [A, B, C, T] = pick(RECIPES.pairPairs);
    const decoys = withDecoys(3, [A, B, C, T]);
    if (!decoys) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[169]=(globalThis.__nulls[169]||0)+1; return null; }
    const rs = [[A, B], [A, C]];
    return { geometry: [A, B, C, ...decoys], field: A, bars: [B, C], decoys, fixed: [], targetIds: [T], targetKind: 'colour', recipeSets: rs, passRule: (s) => rs.some((q) => containsAll(s, q)) };
  }
  if (family === 'field-mixN') {
    let n = spec.require.mixN || 0;
    if (!n && spec.require.mustMixN) n = rng.int(spec.require.mustMixN[0], Math.min(spec.require.mustMixN[1], spec.colours[1]));
    if (n < 2) n = 3;
    const rows = n === 2 ? RECIPES.pairs : n === 3 ? RECIPES.mix3 : RECIPES.mix4;
    const row = pick(rows);
    const ing = rng.shuffle(row.slice(0, n));
    const T = row[n];
    const decoys = withDecoys(n, [...ing, T]);
    if (!decoys) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[182]=(globalThis.__nulls[182]||0)+1; return null; }
    const rs = [ing.slice()];
    return { geometry: [...ing, ...decoys], field: ing[0], bars: ing.slice(1), decoys, fixed: [], targetIds: [T], targetKind: 'colour', recipeSets: rs, mixN: n, passRule: (s) => containsAll(s, rs[0]) };
  }
  if (family === 'field-palette') {
    const row = pick(RECIPES.palettes);
    const [A, B, C, P1, P2, P3] = row;
    if (P3 === P1 || P3 === P2 || deltaEIds(P3, P1) < MIN_DE || deltaEIds(P3, P2) < MIN_DE) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[189]=(globalThis.__nulls[189]||0)+1; return null; }
    const decoys = withDecoys(3, [A, B, C, P1, P2, P3]);
    if (!decoys) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[191]=(globalThis.__nulls[191]||0)+1; return null; }
    const rs = [[A, B], [A, C]];
    return { geometry: [A, B, C, ...decoys], field: A, bars: [B, C], decoys, fixed: [], targetIds: [P1, P2, P3], targetKind: 'palette', recipeSets: rs, passRule: (s) => rs.some((q) => containsAll(s, q)) };
  }
  if (family === 'platform') {
    const [P1, P2, M] = pick(RECIPES.pairs);
    const xs = decoysFor(rng, [P1, P2, M], 1);
    if (!xs) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[198]=(globalThis.__nulls[198]||0)+1; return null; }
    const X = xs[0];
    const decoys = withDecoys(3, [P1, P2, M, X]);
    if (!decoys) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[201]=(globalThis.__nulls[201]||0)+1; return null; }
    const passOnly = [[P1], [P2]];
    return { geometry: [X, P1, P2, ...decoys], fixed: [X], bars: [P1, P2], decoys, targetIds: [P1, P2], targetKind: 'palette', recipeSets: [], platformMix: M,
      passRule: (s) => passOnly.some((q) => q.length === s.length && containsAll(s, q)) };
  }
  if (family === 'live') {
    const ids = decoysFor(rng, [], 2);
    if (!ids) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[208]=(globalThis.__nulls[208]||0)+1; return null; }
    const [S, X] = ids;
    const tgt = decoysFor(rng.fork('t'), ids, 1);
    if (!tgt) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[211]=(globalThis.__nulls[211]||0)+1; return null; }
    const decoys = withDecoys(2, [S, X, tgt[0]]);
    if (!decoys) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[213]=(globalThis.__nulls[213]||0)+1; return null; }
    return { geometry: [S, X, ...decoys], fixed: [X], bars: [S], decoys, targetIds: tgt, targetKind: 'colour', recipeSets: [], passRule: () => false };
  }
  throw new Error(`unknown family ${family}`);
}

/* ---------------- texts ---------------- */

const MECH_COPY = { rotate: 'rotate', rotationRequired: 'rotate', mix: 'mix', mustMixN: 'mix', twoPairs: 'mix', threeMix: 'mix3', palette: 'palette', platform: 'platform', live: 'live' };

function textsFor(rng, { sessionSeed, level, lang, spec, cplan }) {
  const showTarget = level >= 5;
  const colour = cplan.targetIds.length ? posterTextFns.colourText(rng.fork('ct'), cplan.targetIds[0], lang) : { text: '', mode: 'none' };
  const lvl = posterTextFns.levelText(rng.fork('lt'), level, lang);
  const news = spec.capped ? [] : spec.newMechanics.map((m) => MECH_COPY[m]).filter(Boolean);
  const req = [];
  if (spec.require.rotation === 'always') req.push('rotate');
  if (spec.require.mixN >= 3 || cplan.mixN >= 3) req.push('mix3'); else if (spec.require.mixN >= 2) req.push('mix');
  if (spec.require.palette === 'required') req.push('palette');
  if (spec.require.platform) req.push('platform');
  if (spec.require.live) req.push('live');
  const hook = makeCopyHook({ sessionSeed, newMechanics: news, requiredMechanics: req, device: 'desktop' });
  const c = hook(rng.fork('copy'), {
    lang, level, styleId: '', levelText: lvl.text, maxLines: spec.fine.maxLines,
    targetDisplay: showTarget && colour.text ? colour : null,
    paletteColourIds: cplan.targetKind === 'palette' ? cplan.targetIds : undefined,
  });
  return {
    lang, colour, level: lvl, primaryText: c.primaryText, secondary: c.secondary, fine: c.fine,
    fineMaxLines: spec.fine.maxLines, fineRequired: true, showColour: showTarget && cplan.targetKind === 'colour', showLevel: true,
    meta: c.meta, paletteName: c.paletteName, copyKeys: c.copyKeys,
  };
}

/* ---------------- geometry helpers ---------------- */

const rectShape = (w, h) => ({ type: 'polygon', points: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [r2(x), r2(y)]) });

let OBJ_N = 0;
function piece(colourId, shape, x, y, rot, role, designRole) {
  OBJ_N++;
  const movable = role === 'movable';
  return {
    id: `o${OBJ_N}`, kind: 'shape', shape, x: r2(x), y: r2(y), rot: Math.round(rot * 1e4) / 1e4, colourId, blend: null,
    role, movable, rotatable: movable, interactive: movable, rail: null, pivot: false, designRole,
  };
}

/** Rects (x0,y0,x1,y1) of protected zones intersecting the frame, padded. */
function protectedRects(plan, pad) {
  const out = [];
  for (const z of plan.composition.zones.protected) {
    if (z.source === 'ball') continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of z.poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    out.push({ x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad, poly: z.poly });
  }
  return out;
}
const rectsHit = (rects, x0, y0, x1, y1) => rects.some((q) => q.x0 < x1 && x0 < q.x1 && q.y0 < y1 && y0 < q.y1);

/** Free vertical intervals of [y0,y1] for column [x0,x1] after removing protected rects. */
function freeIntervals(rects, x0, x1, y0, y1) {
  const cuts = rects.filter((q) => q.x0 < x1 && x0 < q.x1 && q.y0 < y1 && y0 < q.y1).map((q) => [Math.max(y0, q.y0), Math.min(y1, q.y1)]).sort((a, b) => a[0] - b[0]);
  const out = [];
  let y = y0;
  for (const [a, b] of cuts) { if (a > y) out.push([y, a]); y = Math.max(y, b); }
  if (y < y1) out.push([y, y1]);
  return out;
}

/** Split a length into n parts with seams, each part within [lo, hi] if possible. */
function splitLength(rng, len, seam, lo, hi) {
  const n = Math.max(1, Math.min(Math.floor((len + seam) / (lo + seam)), Math.ceil((len + seam) / (hi + seam))));
  const parts = [];
  const free = len - seam * (n - 1);
  const w = Array.from({ length: n }, () => 1 + rng.float(-0.25, 0.25));
  const sum = w.reduce((s, v) => s + v, 0);
  let acc = 0;
  for (let i = 0; i < n; i++) { const p = (free * w[i]) / sum; parts.push([acc, acc + p]); acc += p + seam; }
  return parts;
}

/**
 * Locked tile field below fieldTop: columns split around protected zones, background seams under 2r.
 * @returns {{x0:number,y0:number,x1:number,y1:number}[]}
 */
function tileField(rng, { F, r, fieldTop, floor, skip, rects, seam, minTile, colsRange }) {
  const tiles = [];
  const regions = [];
  let x = F.x;
  for (const [s0, s1] of skip.slice().sort((a, b) => a[0] - b[0])) { if (s0 - seam - x > 0) regions.push([x, s0 - seam]); x = s1 + seam; }
  if (F.x + F.w - x > 0) regions.push([x, F.x + F.w]);
  const targetW = F.w / rng.int(colsRange[0], colsRange[1]);
  for (const [a, b] of regions) {
    const w = b - a;
    if (w < r * 1.2) continue;
    const cols = splitLength(rng, w, seam, Math.min(minTile, w), Math.max(minTile * 1.2, targetW));
    for (const [c0, c1] of cols) {
      const cx0 = a + c0, cx1 = a + c1;
      for (const [i0, i1] of freeIntervals(rects, cx0, cx1, fieldTop, floor)) {
        if (i1 - i0 < r * 1.2) continue;
        const rows = splitLength(rng, i1 - i0, seam, Math.min(minTile, i1 - i0), minTile * rng.float(1.4, 2.6));
        for (const [y0, y1] of rows) tiles.push({ x0: cx0, y0: i0 + y0, x1: cx1, y1: i0 + y1 });
      }
    }
  }
  return tiles;
}

const tileObj = (colourId, t) => piece(colourId, rectShape(t.x1 - t.x0, t.y1 - t.y0), (t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2, 0, 'movable', 'field');

/** Channel column candidates clear of protected zones; returns x0 of the column. */
function channelX(rng, { F, r, w, rects, fieldTop }) {
  const xs = [];
  const step = r * 0.5;
  for (let x = F.x + r * 0.6; x + w <= F.x + F.w - r * 0.6; x += step) {
    if (rectsHit(rects, x - r * 0.2, F.y, x + w + r * 0.2, F.y + F.h)) continue;
    if (fieldTop - 2 * r < F.y) continue;
    xs.push(x);
  }
  return xs.length ? xs[rng.int(0, xs.length - 1)] : null;
}

/** A start pose for a movable shape: legal (no same-colour overlap, clear of the ball), off the channel, away from text if possible. */
function parkPose(rng, { F, ball, shape, rots, avoidX, others, rects, colourId, tries = 160 }) {
  let best = null;
  for (let t = 0; t < tries; t++) {
    const rot = rots[rng.int(0, rots.length - 1)];
    const probe = { shape, x: 0, y: 0, rot };
    const pts = objectPolygon(probe, { x: 0, y: 0, rot });
    let ex = 0, ey = 0;
    for (const [px, py] of pts) { ex = Math.max(ex, Math.abs(px)); ey = Math.max(ey, Math.abs(py)); }
    if (ex * 2 > F.w || ey * 2 > F.h) continue;
    const x = rng.float(F.x + ex, F.x + F.w - ex), y = rng.float(F.y + ey, F.y + F.h - ey);
    if (avoidX && x + ex > avoidX[0] && x - ex < avoidX[1]) continue;
    const poly = objectPolygon(probe, { x, y, rot });
    if (pointInPolygon([ball.x, ball.y], poly) || polyNearPoint(poly, ball, ball.r * 1.1)) continue;
    if (others.some((o) => o.colourId === colourId && overlapsSame(o, poly))) continue;
    const score = rectsHit(rects, x - ex, y - ey, x + ex, y + ey) ? 1 : 0;
    if (!best || score < best.score) best = { x, y, rot, score };
    if (score === 0) break;
  }
  return best;
}

function polyNearPoint(poly, p, d) {
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - ax) * ex + (p.y - ay) * ey) / l2)) : 0;
    if (Math.hypot(ax + ex * t - p.x, ay + ey * t - p.y) < d) return true;
  }
  return false;
}

function overlapsSame(o, poly) {
  const op = objectPolygon(o);
  return polysOverlap(op, poly);
}

function polysOverlap(a, b) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
      const nx = y1 - y2, ny = x2 - x1;
      let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
      for (const [x, y] of a) { const d = x * nx + y * ny; amin = Math.min(amin, d); amax = Math.max(amax, d); }
      for (const [x, y] of b) { const d = x * nx + y * ny; bmin = Math.min(bmin, d); bmax = Math.max(bmax, d); }
      const len = Math.hypot(nx, ny) || 1;
      if (amax / len <= bmin / len + 0.05 || bmax / len <= amin / len + 0.05) return false;
    }
  }
  return true;
}

/* ---------------- puzzle builders ---------------- */

function buildPuzzle(family, ctx) {
  OBJ_N = 0;
  const F = ctx.plan.composition.frame;
  const r = ctx.plan.composition.ball.r;
  const base = { ...ctx, F, r, floor: F.y + F.h, rects: protectedRects(ctx.plan, r * G.field.protectPadR), diff: ctx.spec.difficulty };
  switch (family) {
    case 'title': return buildTitle(base);
    case 'clear-trap': return buildTrap(base);
    case 'field-clear': return buildLids(base);
    case 'platform': return buildPlatform(base);
    case 'live': return buildLive(base);
    default: return buildField(family, base);
  }
}

/** Mix-field families: a locked field of colour A, a channel tile under the ball, ingredient bars that must cover it. */
function buildField(family, b) {
  const { F, r, floor, rects, rng, cplan, spec } = b;
  const bw = r * (spec.level >= 30 ? rng.float(2.45, 2.7) : rng.float(G.field.barWidthR[0], G.field.barWidthR[1]));
  const seam = r * rng.float(G.field.seamR[0], G.field.seamR[1]);
  const fieldTop0 = F.y + 2 * r + r * 0.15;
  const x0 = channelX(rng, { F, r, w: bw, rects, fieldTop: fieldTop0 });
  if (x0 == null) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[413]=(globalThis.__nulls[413]||0)+1; return null; }
  const ball = { x: x0 + bw / 2, y: fieldTop0 - r, r };
  const fieldTop = ball.y + r;
  const Hc = floor - fieldTop;
  const A = /** @type {string} */ (cplan.field);
  const minTile = r * G.field.minTileR;
  const tiles = tileField(rng.fork('tiles'), { F, r, fieldTop, floor, skip: [[x0, x0 + bw]], rects, seam, minTile, colsRange: spec.difficulty.columns });
  const objects = tiles.map((t) => tileObj(A, t));
  const channel = piece(A, rectShape(bw, Hc), x0 + bw / 2, fieldTop + Hc / 2, 0, 'movable', 'channel');
  objects.unshift(channel);

  // Ingredient bars and their solution poses.
  const bars = [];
  const steps = [];
  const cx = x0 + bw / 2;
  const fl = floor;
  const ids = cplan.bars;
  if (family === 'field-mix' && spec.difficulty.splitPieces >= 2) {
    const h1 = Hc * rng.float(0.38, 0.62), h2 = Hc - h1;
    const p1 = piece(ids[0], rectShape(bw, h1), 0, 0, 0, 'movable', 'ingredient');
    const p2 = piece(ids[0], rectShape(bw, h2), 0, 0, 0, 'movable', 'ingredient');
    bars.push(p1, p2);
    steps.push({ objectId: p1.id, x: cx, y: fl - h1 / 2, rot: 0 }, { objectId: p2.id, x: cx, y: fl - h1 - h2 / 2, rot: 0 });
  } else if (family === 'field-pairs' || family === 'field-palette') {
    const ov = r * rng.float(1.2, 2.2);
    const hb = Math.min(Hc * 0.82, (Hc + ov) * rng.float(0.42, 0.58));
    const hc = Hc + ov - hb;
    if (hb >= Hc - r || hc >= Hc - r) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[440]=(globalThis.__nulls[440]||0)+1; return null; }
    const pb = piece(ids[0], rectShape(bw, hb), 0, 0, 0, 'movable', 'ingredient');
    const pc = piece(ids[1], rectShape(bw, hc), 0, 0, 0, 'movable', 'ingredient');
    bars.push(pb, pc);
    steps.push({ objectId: pb.id, x: cx, y: fieldTop + hb / 2 - BALL_EPS, rot: 0 }, { objectId: pc.id, x: cx, y: fl - hc / 2, rot: 0 });
  } else {
    for (const id of ids) {
      const p = piece(id, rectShape(bw, Hc), 0, 0, 0, 'movable', 'ingredient');
      bars.push(p);
      steps.push({ objectId: p.id, x: cx, y: fl - Hc / 2, rot: 0 });
    }
  }
  // Start poses: rotated when rotation is required (or sometimes on 'some' levels).
  const rotReq = spec.require.rotation === 'always' || (spec.require.rotation === 'some' && rng.chance(0.5));
  const rotatedIds = [];
  const placed = objects.slice();
  for (const p of bars) {
    const h = Math.max(...p.shape.points.map(([, y]) => y)) * 2;
    let rots = [0];
    if (rotReq) {
      const fits = h + 2 * r < F.w;
      rots = fits ? [Math.PI / 2, -Math.PI / 2] : [24 * DEG, -24 * DEG, 32 * DEG, -32 * DEG];
    }
    const pose = parkPose(rng, { F, ball, colourId: p.colourId, shape: p.shape, rots, avoidX: [x0 - r * 0.5, x0 + bw + r * 0.5], others: placed, rects });
    if (!pose) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[464]=(globalThis.__nulls[464]||0)+1; return null; }
    Object.assign(p, { x: r2(pose.x), y: r2(pose.y), rot: pose.rot });
    if (rotReq) rotatedIds.push(p.id);
    placed.push(p);
  }
  // Collision-only decoys.
  const decoyObjs = [];
  for (const id of cplan.decoys) {
    const w = r * rng.float(1.8, 4.5), h = r * rng.float(1.2, 3.2);
    const shape = rectShape(w, h);
    const pose = parkPose(rng, { F, ball, colourId: id, shape, rots: [0, Math.PI / 2, 0.3, -0.3], avoidX: [x0 - r, x0 + bw + r], others: placed, rects });
    if (!pose) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[475]=(globalThis.__nulls[475]||0)+1; return null; }
    const p = piece(id, shape, pose.x, pose.y, pose.rot, 'movable', 'decoy');
    decoyObjs.push(p);
    placed.push(p);
  }
  objects.push(...bars, ...decoyObjs);
  const groups = family === 'field-mix' ? [bars.map((p) => p.id)] : bars.map((p) => [p.id]);
  return {
    ball, objects, collisionMode: 'byColour', steps, actions: [],
    requirements: {
      noPlainWin: true, groups, rotationIds: rotReq ? rotatedIds : [], perturb: { x: 0.15, y: 0, rot: 0 },
      rotationAlways: spec.require.rotation === 'always', paletteTwo: family === 'field-palette',
    },
    meta: { channel: { x0, x1: x0 + bw, top: fieldTop }, bw, seam, Hc },
  };
}

/** Level 1: a V-trap of two bars under the ball; clear both. */
function buildTrap(b) {
  const { F, r, floor, rects, rng, cplan } = b;
  const A = /** @type {string} */ (cplan.field);
  const L = r * rng.float(G.trap.barLengthR[0], G.trap.barLengthR[1]);
  const th = r * rng.float(G.trap.barThickR[0], G.trap.barThickR[1]);
  const ang = rng.float(G.trap.angleDeg[0], G.trap.angleDeg[1]) * DEG;
  const gap = r * 0.9;
  const half = gap / 2 + (L / 2) * Math.cos(ang);
  const xs = [];
  for (let x = F.x + half + L * 0.6; x <= F.x + F.w - half - L * 0.6; x += r) if (!rectsHit(rects, x - half - L * 0.6, F.y, x + half + L * 0.6, floor)) xs.push(x);
  if (!xs.length) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[503]=(globalThis.__nulls[503]||0)+1; return null; }
  const cx = xs[rng.int(0, xs.length - 1)];
  const vy = F.y + F.h * rng.float(0.32, 0.45);
  const cyBar = vy - (L / 2) * Math.sin(ang);
  const left = piece(A, rectShape(L, th), cx - half, cyBar, ang, 'movable', 'trap');
  const right = piece(A, rectShape(L, th), cx + half, cyBar, -ang, 'movable', 'trap');
  const ball = { x: cx, y: F.y + r * 1.6, r };
  const objects = [left, right];
  if (rng.chance(0.6)) {
    const s = r * rng.float(1.6, 2.6);
    const pose = parkPose(rng, { F, ball, colourId: A, shape: rectShape(s, s), rots: [0, 0.4], avoidX: [cx - half - L, cx + half + L], others: objects, rects });
    if (pose) objects.push(piece(A, rectShape(s, s), pose.x, pose.y, pose.rot, 'movable', 'extra'));
  }
  // Solution: drop both bars well clear of the fall line (no careful positioning).
  const steps = [];
  for (const p of [left, right]) {
    const side = p === left ? -1 : 1;
    const ex = (L / 2) * Math.cos(ang) + th;
    const tx = side < 0 ? F.x + ex + 2 : F.x + F.w - ex - 2;
    if (Math.abs(tx - cx) < ex + r * 1.5) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[522]=(globalThis.__nulls[522]||0)+1; return null; }
    steps.push({ objectId: p.id, x: tx, y: p.y, rot: p.rot });
  }
  return { ball, objects, collisionMode: 'allSolid', steps, actions: [], requirements: { noPlainWin: false, groups: [], rotationIds: [] }, meta: { cx } };
}

/** Levels 2-4: lids blocking a free shaft, held by collars at their row; they pass through the other-colour field below. */
function buildLids(b) {
  const { F, r, floor, rects, rng, cplan, spec } = b;
  const nLids = cplan.lids.length;
  const rotate = spec.level >= 3;
  const shaftW = r * rng.float(2.6, 3.2);
  const seam = r * rng.float(G.field.seamR[0], G.field.seamR[1]);
  const th = r * rng.float(0.8, 1.05);
  const cs = th * 1.2;
  const lidLen = Math.min(F.w - 2 * cs - 3 * r, F.h * 0.62, r * rng.float(6.5, 9));
  const top0 = F.y + 2.15 * r;
  const x0 = channelX(rng, { F, r, w: shaftW, rects, fieldTop: top0 });
  if (x0 == null) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[540]=(globalThis.__nulls[540]||0)+1; return null; }
  const cx = x0 + shaftW / 2;
  const ball = { x: cx, y: F.y + r * 1.05, r };
  const lx = Math.min(Math.max(cx + rng.float(-0.25, 0.25) * (lidLen - shaftW), F.x + lidLen / 2 + cs + 1), F.x + F.w - lidLen / 2 - cs - 1);
  if (Math.abs(lx - cx) > lidLen / 2 - shaftW / 2 - r * 0.3) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[544]=(globalThis.__nulls[544]||0)+1; return null; }
  const lidYs = [];
  for (let i = 0; i < nLids; i++) lidYs.push(ball.y + r + th / 2 + 0.6 + i * (th + r * 2.4));
  const fieldTop = lidYs[nLids - 1] + th / 2 + r * 2.2;
  if (floor - fieldTop < lidLen + r) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[548]=(globalThis.__nulls[548]||0)+1; return null; }
  const tiles = tileField(rng.fork('tiles'), { F, r, fieldTop, floor, skip: [[x0, x0 + shaftW]], rects, seam, minTile: r * G.field.minTileR, colsRange: [3, 5] });
  const objects = tiles.map((t, i) => tileObj(cplan.others[i % cplan.others.length], t));
  const lids = [];
  lidYs.forEach((y, i) => {
    const col = cplan.lids[i];
    const lid = piece(col, rectShape(lidLen, th), lx, y, 0, 'movable', 'lid');
    lids.push(lid);
    objects.push(lid);
    for (const side of [-1, 1]) objects.push(piece(col, rectShape(cs, cs), lx + side * (lidLen / 2 + cs / 2 + 0.6), y, 0, 'movable', 'collar'));
  });
  // Solution: lower each lid into the field, turn it upright (3-4), park it beside the shaft.
  const steps = [];
  const side = cx - F.x > F.x + F.w - cx ? -1 : 1;
  const extX = rotate ? th / 2 : lidLen / 2;
  for (let i = 0; i < lids.length; i++) {
    const lid = lids[i];
    const ymid = floor - lidLen / 2 - 1 - i * 0;
    const tx = cx + side * (shaftW / 2 + extX + r * 0.8 + i * (th + r * 0.6));
    if (tx - extX < F.x || tx + extX > F.x + F.w) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[567]=(globalThis.__nulls[567]||0)+1; return null; }
    steps.push({ objectId: lid.id, x: lx, y: rotate ? ymid : floor - th / 2 - 1 - i * th * 1.4, rot: 0 });
    if (rotate) steps.push({ objectId: lid.id, x: lx, y: ymid, rot: Math.PI / 2 });
    steps.push({ objectId: lid.id, x: tx, y: rotate ? ymid : floor - th / 2 - 1 - i * th * 1.4, rot: rotate ? Math.PI / 2 : 0 });
  }
  return {
    ball, objects, collisionMode: 'allSolid', steps, actions: [],
    requirements: { noPlainWin: false, groups: [], rotationIds: [], rotationNatural: rotate },
    meta: { shaft: [x0, x0 + shaftW] },
  };
}

/** Level 0: self-winning title poster; the ball rolls off a tilted bar. */
function buildTitle(b) {
  const { F, r, rects, rng, cplan } = b;
  const ids = cplan.fixed;
  const L = r * rng.float(5, 8), th = r * rng.float(0.8, 1.2);
  const ang = rng.float(18, 30) * DEG * (rng.chance(0.5) ? 1 : -1);
  const xs = [];
  for (let x = F.x + L; x <= F.x + F.w - L; x += r) if (!rectsHit(rects, x - L * 0.7, F.y, x + L * 0.7, F.y + F.h * 0.7)) xs.push(x);
  if (!xs.length) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[587]=(globalThis.__nulls[587]||0)+1; return null; }
  const bx = xs[rng.int(0, xs.length - 1)];
  const ball = { x: bx, y: F.y + r * 1.6, r };
  const by = F.y + F.h * rng.float(0.3, 0.5);
  const offset = (L / 4) * Math.sign(ang);
  const bar = piece(ids[0], rectShape(L, th), bx + offset, by, ang, 'fixed', 'ramp');
  bar.rot = Math.round(ang * 1e4) / 1e4;
  const objects = [bar];
  const fallX = bx + Math.sign(ang) * (L * 0.75);
  for (let i = 0; i < 6 && objects.length < 3 + (ids.length > 2 ? 1 : 0); i++) {
    const w = r * rng.float(1.5, 4), h = r * rng.float(1.2, 3.5);
    const shape = rectShape(w, h);
    const pose = parkPose(rng, { F, ball, colourId: ids[(objects.length) % ids.length], shape, rots: [0, 0.2, -0.2, 0.5], avoidX: [Math.min(bx, fallX) - L * 0.4, Math.max(bx, fallX) + L * 0.4], others: objects, rects });
    if (pose) objects.push(piece(ids[(objects.length) % ids.length], shape, pose.x, pose.y, pose.rot, 'fixed', 'decor'));
  }
  if (objects.length < 3) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[602]=(globalThis.__nulls[602]||0)+1; return null; }
  for (const o of objects) { o.movable = false; o.rotatable = false; o.interactive = false; }
  return { ball, objects, collisionMode: 'allSolid', steps: [], actions: [], requirements: { selfWin: true, touchId: bar.id, groups: [], rotationIds: [] }, meta: {} };
}

/** U-shaped cup as three fixed rectangles. */
function cup(colourId, cx, topY, inner, wall, depth) {
  return [
    piece(colourId, rectShape(inner + 2 * wall, wall), cx, topY + depth - wall / 2, 0, 'fixed', 'cup'),
    piece(colourId, rectShape(wall, depth), cx - inner / 2 - wall / 2, topY + depth / 2, 0, 'fixed', 'cup'),
    piece(colourId, rectShape(wall, depth), cx + inner / 2 + wall / 2, topY + depth / 2, 0, 'fixed', 'cup'),
  ];
}

/** Platform (21-25): a fixed cup traps the ball; two passable palette bars overlap into a slanted solid platform. */
function buildPlatform(b) {
  const { F, r, floor, rects, rng, cplan } = b;
  const [X] = cplan.fixed;
  const [P1, P2] = cplan.bars;
  const inner = r * rng.float(G.platform.cupInnerR[0], G.platform.cupInnerR[1]);
  const wall = r * 0.9;
  const depth = F.h * rng.float(G.platform.cupDepthFrac[0], G.platform.cupDepthFrac[1]) * 0.45;
  const side = rng.chance(0.5) ? 1 : -1;
  const L = r * rng.float(G.platform.barLengthR[0], G.platform.barLengthR[1]);
  const th = r * rng.float(0.8, 1.0);
  const margin = inner / 2 + wall + L;
  const xs = [];
  for (let x = F.x + margin; x <= F.x + F.w - margin; x += r) if (!rectsHit(rects, x - inner, F.y, x + inner, floor)) xs.push(x);
  if (!xs.length) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[630]=(globalThis.__nulls[630]||0)+1; return null; }
  const cx = xs[rng.int(0, xs.length - 1)];
  const ball = { x: cx, y: F.y + r * 1.4, r };
  // Solution platform: slanted, from just under the ball down past the cup rim on `side`.
  const a = rng.float(20, 28) * DEG;
  const ang = side * a;
  const yU = ball.y + r + th + r * 0.5;
  const ux0 = cx - side * r * 0.8;
  const pcx = ux0 + side * (L / 2) * Math.cos(a);
  const pcy = yU + (L / 2) * Math.sin(a);
  const cupTop = Math.max(F.y + F.h * rng.float(0.42, 0.55), yU + L * Math.sin(a) + 2 * r);
  if (cupTop + depth > floor - 2 * r) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[641]=(globalThis.__nulls[641]||0)+1; return null; }
  if (Math.abs(ux0 + side * L * Math.cos(a) - cx) < inner / 2 + wall + r * 1.3) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[642]=(globalThis.__nulls[642]||0)+1; return null; }
  const objects = cup(X, cx, cupTop, inner, wall, depth);
  const bar1 = piece(P1, rectShape(L, th), 0, 0, 0, 'movable', 'platform');
  const bar2 = piece(P2, rectShape(L, th), 0, 0, 0, 'movable', 'platform');
  const placed = objects.slice();
  for (const p of [bar1, bar2]) {
    const pose = parkPose(rng, { F, ball, colourId: p.colourId, shape: p.shape, rots: [0], avoidX: [cx - inner, cx + inner], others: placed, rects });
    if (!pose) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[649]=(globalThis.__nulls[649]||0)+1; return null; }
    Object.assign(p, { x: r2(pose.x), y: r2(pose.y), rot: 0 });
    placed.push(p);
  }
  const decoyObjs = [];
  for (const id of cplan.decoys) {
    const s = r * rng.float(1.6, 3);
    const pose = parkPose(rng, { F, ball, colourId: id, shape: rectShape(s, s), rots: [0, 0.4], avoidX: [cx - inner * 2, cx + inner * 2], others: placed, rects });
    if (!pose) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[657]=(globalThis.__nulls[657]||0)+1; return null; }
    const p = piece(id, rectShape(s, s), pose.x, pose.y, pose.rot, 'movable', 'decoy');
    decoyObjs.push(p);
    placed.push(p);
  }
  objects.push(bar1, bar2, ...decoyObjs);
  const steps = [
    { objectId: bar1.id, x: pcx, y: pcy, rot: ang },
    { objectId: bar2.id, x: pcx, y: pcy, rot: ang },
  ];
  return {
    ball, objects, collisionMode: 'byColour', steps, actions: [],
    requirements: { platform: true, groups: [[bar1.id], [bar2.id]], rotationIds: [bar1.id, bar2.id], rotationAlways: true },
    meta: { cup: { cx, top: cupTop, inner, wall, depth }, platform: { x: pcx, y: pcy, rot: ang } },
  };
}

/** Live (26-29): two cups and a return shelf; one deflector must be moved while the ball runs. */
function buildLive(b) {
  const { F, r, floor, rng, cplan, spec } = b;
  const [S] = cplan.bars;
  const [X] = cplan.fixed;
  const dir = rng.chance(0.5) ? 1 : -1;
  const ux = (v) => (dir > 0 ? F.x + v * F.w : F.x + F.w - v * F.w);
  const inner = r * 3.4, wall = r * 0.9, depth = r * 2.8;
  const ballX = ux(rng.float(0.42, 0.5));
  const ball = { x: ballX, y: F.y + r * 1.4, r };
  const cupATop = F.y + F.h * 0.26;
  const objects = cup(X, ballX, cupATop, inner, wall, depth);
  // Shelf: below cup A, sloping back toward the start side, ending at the gap.
  const shelfAng = rng.float(G.live.shelfAngleDeg[0], G.live.shelfAngleDeg[1]) * DEG * (2 - spec.difficulty.timeWindow);
  const sx0 = ux(0.22), sx1 = ux(0.86);
  const sy1 = F.y + F.h * 0.42;
  const sy0 = sy1 + Math.min(Math.abs(sx1 - sx0) * Math.tan(shelfAng), F.h * 0.2);
  const sLen = Math.hypot(sx1 - sx0, sy0 - sy1);
  const shelf = piece(X, rectShape(sLen, r * 0.8), (sx0 + sx1) / 2, (sy0 + sy1) / 2, 0, 'fixed', 'shelf');
  shelf.rot = Math.round(Math.atan2(sy1 - sy0, sx1 - sx0) * 1e4) / 1e4;
  if (dir < 0) shelf.rot = Math.round(Math.atan2(sy0 - sy1, sx0 - sx1) * 1e4) / 1e4;
  objects.push(shelf);
  const gapX = sx0 - dir * r * 1.2;
  const cupBTop = sy0 + r * 2.4;
  if (cupBTop + depth > floor - r) { globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls[698]=(globalThis.__nulls[698]||0)+1; return null; }
  objects.push(...cup(X, gapX, cupBTop, inner, wall, depth));
  const L = r * 6, th = r * 0.85;
  const deflector = piece(S, rectShape(L, th), 0, 0, 0, 'movable', 'deflector');
  const parkX = ux(0.9);
  deflector.x = r2(Math.min(Math.max(parkX, F.x + L / 2 + 2), F.x + F.w - L / 2 - 2));
  deflector.y = r2(floor - th / 2 - r * 0.3);
  deflector.rot = 0;
  objects.push(deflector);
  const decoyObjs = [];
  for (const id of cplan.decoys) {
    const s = r * rng.float(1.4, 2.2);
    const p = piece(id, rectShape(s, s), ux(0.95), F.y + F.h * 0.12, 0, 'movable', 'decoy');
    decoyObjs.push(p);
  }
  objects.push(...decoyObjs);
  const a1 = dir * 26 * DEG;
  const p1 = { x: ballX + dir * L * 0.32, y: cupATop - r * 1.3, rot: a1 };
  const a2 = -dir * 26 * DEG;
  const p2 = { x: gapX - dir * L * 0.3, y: cupBTop - r * 1.3, rot: a2 };
  return {
    ball, objects, collisionMode: 'byColour',
    steps: [{ objectId: deflector.id, ...p1 }],
    actions: [{ objectId: deflector.id, to: p2, duration: G.live.actionSeconds, t: null }],
    requirements: { live: true, groups: [[deflector.id]], rotationIds: [deflector.id], rotationAlways: true, liveId: deflector.id, poses: { p1, p2 } },
    meta: { dir, gapX, cupATop, cupBTop },
  };
}

/* ---------------- assembly ---------------- */

function assemble({ spec, plan, cplan, puzzle, family, level, seed, sessionSeed }) {
  const comp = plan.composition;
  const F = comp.frame;
  const ball = { ...comp.ball, x: r2(puzzle.ball.x), y: r2(puzzle.ball.y), r: puzzle.ball.r };
  const isGame = level >= 1;
  const decor = comp.decor.filter((d) => !isGame || d.layer === 'border' || comp.borderArt.includes(d.id));
  const composition = { ...comp, decor, fixedGeometry: isGame ? [] : comp.fixedGeometry, ball };
  delete composition.zones;
  const target = {
    kind: cplan.targetKind, colourIds: cplan.targetIds, colourId: cplan.targetIds[0] ?? null,
    paletteName: cplan.targetKind === 'palette' ? plan.texts.paletteName ?? null : null,
    display: plan.texts.colour ? { mode: plan.texts.colour.mode, text: plan.texts.colour.text } : null,
    recipes: cplan.recipeSets.map((m) => ({ mix: m.slice(), difference: [] })),
    recipe: cplan.recipeSets[0] ? { mix: cplan.recipeSets[0].slice(), difference: [] } : null,
  };
  const transforms = {};
  for (const s of puzzle.steps) transforms[s.objectId] = { x: r2(s.x), y: r2(s.y), rot: s.rot };
  const ctrl = spec.controls;
  const geometryIds = [...new Set(puzzle.objects.filter((o) => o.role !== 'decorative').map((o) => o.colourId))];
  return {
    schema: 2, level, seed, sessionSeed,
    spec: { family, colours: spec.colours, collisionMode: puzzle.collisionMode, require: spec.require, capped: spec.capped, difficulty: spec.difficulty },
    difficulty: difficultyFor(level), mechanics: spec.mechanics, newMechanics: spec.capped ? [] : spec.newMechanics,
    poster: plan.poster, frame: F, destination: comp.destination, background: cplan.palette.background,
    style: plan.style, palette: cplan.palette, composition, texts: comp.textSlots,
    collisionMode: puzzle.collisionMode,
    objects: puzzle.objects, ball, target,
    colours: { geometry: geometryIds, roles: { field: cplan.field ?? null, bars: cplan.bars, decoys: cplan.decoys, fixed: cplan.fixed } },
    controls: { ...comp.controls, slot: comp.controlSlot, start: true, undo: !!ctrl.undo, archive: !!ctrl.archive, mute: !!ctrl.mute, liveMovement: !!spec.require.live },
    solution: { steps: puzzle.steps.map((s) => ({ objectId: s.objectId, x: r2(s.x), y: r2(s.y), rot: s.rot })), transforms, actions: puzzle.actions },
    requirements: puzzle.requirements,
    fine: { lines: plan.texts.fine?.lines ?? [], mandatorySetIds: plan.texts.fine?.mandatorySetIds ?? [], overflow: !!plan.texts.fine?.overflow },
    copyKeys: plan.texts.copyKeys ?? null,
    scores: comp.scores,
    meta: puzzle.meta,
    validation: null,
  };
}
