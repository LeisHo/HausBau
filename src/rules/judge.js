// @ts-check
// Single source of truth for collision-by-colour, overlap regions, world building and the win rule.
// Used by the runtime (via game/rulesAdapter.js), the generator and the validator.
// see docs/GENERATION_RULES.md § Rules (judge)
import * as physics from '../physics/world.js';
import { resolveColour, SNAP_DELTA_E } from '../colour/mixing.js';
import { getColour } from '../colour/colourIndex.js';
import { deltaE2000, rgbToLab } from '../colour/colourMath.js';
import { clipIntersection, clipDifference, clipUnion, multiPolygonArea, pointInPolygon, convexPolygonsIntersect } from '../core/geometry.js';

/** A displayed colour within this ΔE2000 of a passable colour is passable (one constant everywhere). */
export const MATCH_DELTA_E = SNAP_DELTA_E;
/** Ball bottom within this distance of the destination edge counts as on it. */
export const DEST_TOLERANCE = 2.5;
const MIN_AREA = 0.5;
/** Solid regions thinner than this (mean thickness, units) are dropped: contact-precision slivers. */
export const SLIVER = 0.75;
/** Overlap clusters are morphologically opened by this radius: solid features thinner than 2x vanish. */
export const OPEN_RADIUS = 0.4;
const CIRCLE_SEGMENTS = 40;

/** @typedef {{x:number,y:number,rot:number}} Pose */
/** @typedef {Record<string, Pose>} Transforms */
/** @typedef {'allSolid'|'byColour'|'mixPassable'} CollisionMode */

/** The playable image frame; whole poster for legacy data. */
export function frameOf(level) {
  return level.frame || { x: 0, y: 0, w: level.poster.width, h: level.poster.height };
}

/** World polygon of an object at a pose (or its own start pose). */
export function objectPolygon(obj, t = obj) {
  if (obj.shape.type === 'circle') {
    const out = [];
    for (let i = 0; i < CIRCLE_SEGMENTS; i++) {
      const a = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
      out.push([t.x + Math.cos(a) * obj.shape.r, t.y + Math.sin(a) * obj.shape.r]);
    }
    return out;
  }
  const c = Math.cos(t.rot || 0), s = Math.sin(t.rot || 0);
  return obj.shape.points.map(([x, y]) => [t.x + x * c - y * s, t.y + x * s + y * c]);
}

/** Objects that take part in collision and overlap mixing, in paint order. */
export function regionShapes(level) {
  return level.objects.filter((o) => o.role !== 'decorative');
}

/** Start transforms of every collider. @returns {Transforms} */
export function startTransforms(level) {
  /** @type {Transforms} */
  const t = {};
  for (const o of regionShapes(level)) t[o.id] = { x: o.x, y: o.y, rot: o.rot || 0 };
  return t;
}

/** Background colour id of a level (v2 field, then palette). */
const backgroundOf = (level) => level.background ?? level.palette?.background;

/** Passable colour ids for the level's collision mode. */
export function passableIds(level) {
  const bg = backgroundOf(level);
  if ((level.version ?? 0) >= 1) {
    // ver 1: only target-coloured areas pass; a shape matching the background stays solid (empty background has no solid at all).
    if ((level.collisionMode ?? 'byColour') === 'allSolid') return [];
    const t1 = level.target || {};
    return (t1.colourIds ?? (t1.colourId ? [t1.colourId] : [])).filter(Boolean);
  }
  if ((level.collisionMode ?? 'byColour') === 'allSolid') return [bg].filter(Boolean);
  const t = level.target || {};
  const ids = t.colourIds ?? (t.colourId ? [t.colourId] : []);
  return [bg, ...ids].filter(Boolean);
}

/**
 * Displayed colour of an overlap set: the mix of the DISTINCT colour set (difference is out of scope).
 * @param {any[]} shapes
 * @returns {{hex:string, colourId:string|null, rgb:number[]}|null}
 */
export function regionColour(shapes) {
  const ids = [...new Set(shapes.filter((s) => s && s.colourId && s.mixes !== false).map((s) => s.colourId))];
  if (!ids.length) {
    const any = shapes.find((s) => s && s.colourId);
    if (!any) return null;
    const rec = getColour(any.colourId);
    return { hex: rec.hex, colourId: any.colourId, rgb: rec.rgb };
  }
  const r = resolveColour({ mix: ids, difference: [] });
  return { hex: r.hex, colourId: r.colourId, rgb: r.rgb };
}

/** @type {Map<string, number[]>} */
const labCache = new Map();
const labOfId = (id) => {
  let v = labCache.get(id);
  if (!v) { v = rgbToLab(getColour(id).rgb); labCache.set(id, v); }
  return v;
};

/**
 * 'passable' or 'solid' for a displayed colour.
 * @param {any} level
 * @param {{colourId?:string|null, rgb?:number[], hex?:string}|null} colour
 * @returns {'solid'|'passable'}
 */
export function classifyColour(level, colour) {
  if (!colour) return 'passable';
  const pass = passableIds(level);
  if (colour.colourId && pass.includes(colour.colourId)) return 'passable';
  if ((level.collisionMode ?? 'byColour') === 'allSolid') return 'solid';
  const rgb = colour.rgb ?? (colour.colourId ? getColour(colour.colourId).rgb : null);
  if (!rgb) return 'solid';
  const lab = rgbToLab(rgb);
  for (const id of pass) if (deltaE2000(lab, labOfId(id)) <= MATCH_DELTA_E) return 'passable';
  return 'solid';
}

/** Classification of a distinct colour-id set (overlap of those colours). */
export function classifySet(level, ids, mode = level.collisionMode ?? 'byColour') {
  const distinct = [...new Set(ids)];
  if (!distinct.length) return 'passable';
  const bg = backgroundOf(level);
  if ((level.version ?? 0) >= 1) {
    if (mode === 'allSolid') return 'solid';
    if (mode === 'mixPassable' && distinct.length >= 2) return 'passable';
    const r1 = resolveColour({ mix: distinct, difference: [] });
    return classifyColour({ ...level, collisionMode: 'byColour' }, { colourId: r1.colourId, rgb: r1.rgb });
  }
  if (mode === 'allSolid') return distinct.every((id) => id === bg) ? 'passable' : 'solid';
  if (mode === 'mixPassable' && distinct.filter((id) => id !== bg).length >= 2) return 'passable';
  const mixIds = distinct.filter((id) => id !== bg);
  if (!mixIds.length) return 'passable';
  const r = resolveColour({ mix: mixIds, difference: [] });
  return classifyColour({ ...level, collisionMode: 'byColour' }, { colourId: r.colourId, rgb: r.rgb });
}

/**
 * Split shapes into regions covering their union, each tagged with the exact covering id set.
 * @param {{id:string, polygon:[number,number][]}[]} polys
 */
export function arrangement(polys) {
  /** @type {{ids:string[], mp:any}[]} */
  let regions = [];
  for (const g of polys) {
    if (!g.polygon || g.polygon.length < 3) continue;
    let remaining = [[g.polygon]];
    /** @type {{ids:string[], mp:any}[]} */
    const next = [];
    for (const r of regions) {
      const inter = safe(() => clipIntersection(r.mp, g.polygon));
      if (inter.length && multiPolygonArea(inter) > MIN_AREA) {
        const rest = safe(() => clipDifference(r.mp, g.polygon));
        if (rest.length && multiPolygonArea(rest) > MIN_AREA) next.push({ ids: r.ids, mp: rest });
        next.push({ ids: r.ids.concat(g.id), mp: inter });
        remaining = safe(() => clipDifference(remaining, r.mp));
      } else next.push(r);
    }
    if (remaining.length && multiPolygonArea(remaining) > MIN_AREA) next.push({ ids: [g.id], mp: remaining });
    regions = next;
  }
  return regions;
}

function safe(fn) {
  try { return fn(); } catch { return []; }
}

const bboxOf = (pts) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1 };
};
const bbOverlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Physics solid inputs for a configuration.
 * @param {any} level
 * @param {Transforms} [transforms]
 * @param {{mode?:CollisionMode, exclude?:Set<string>|string[]}} [opts]
 */
export function solidInputs(level, transforms = {}, opts = {}) {
  const mode = opts.mode ?? level.collisionMode ?? 'byColour';
  const exclude = new Set(opts.exclude ?? []);
  const items = regionShapes(level).filter((o) => !exclude.has(o.id)).map((o) => {
    const t = transforms[o.id] || o;
    const polygon = objectPolygon(o, t);
    return { o, polygon, bb: bboxOf(polygon), pose: { x: t.x, y: t.y, rot: t.rot || 0 } };
  });
  // Clusters of shapes linked by a different-colour overlap.
  const parent = items.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.o.colourId === b.o.colourId || !bbOverlap(a.bb, b.bb)) continue;
      if (!convexPolygonsIntersect(a.polygon, b.polygon)) continue;
      if (multiPolygonArea(safe(() => clipIntersection(a.polygon, b.polygon))) <= MIN_AREA) continue;
      parent[find(i)] = find(j);
    }
  }
  /** @type {Map<number, typeof items>} */
  const groups = new Map();
  items.forEach((it, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(it); });
  const solids = [];
  for (const g of groups.values()) {
    if (g.length === 1) {
      const it = g[0];
      if (classifySet(level, [it.o.colourId], mode) === 'passable') continue;
      solids.push({ id: it.o.id, kind: 'polygon', points: it.polygon, origin: it.pose });
      continue;
    }
    const byId = new Map(g.map((it) => [it.o.id, it.o]));
    const regions = arrangement(g.map((it) => ({ id: it.o.id, polygon: it.polygon })));
    const solidMps = [];
    for (const r of regions) {
      const ids = r.ids.map((id) => byId.get(id).colourId);
      if (classifySet(level, ids, mode) === 'solid') solidMps.push(r.mp);
    }
    if (!solidMps.length) continue;
    const mp = dropSlivers(openMp(solidMps.length === 1 ? solidMps[0] : safe(() => clipUnion(solidMps)), OPEN_RADIUS));
    if (mp.length) solids.push({ id: `c:${g.map((it) => it.o.id).sort().join('+')}`, kind: 'region', polygons: mp });
  }
  return solids;
}

const shiftMp = (mp, dx, dy) => mp.map((poly) => poly.map((ring) => ring.map(([x, y]) => [x + dx, y + dy])));

/** Opening (erode then dilate) by an axis-aligned square of half-size d. */
function openMp(mp, d) {
  if (!mp.length || d <= 0) return mp;
  const corners = [[d, d], [d, -d], [-d, d], [-d, -d]];
  let er = shiftMp(mp, -corners[0][0], -corners[0][1]);
  for (let i = 1; i < 4 && er.length; i++) er = safe(() => clipIntersection(er, shiftMp(mp, -corners[i][0], -corners[i][1])));
  if (!er.length) return [];
  return safe(() => clipUnion(corners.map(([x, y]) => shiftMp(er, x, y))));
}

/** Remove polygons whose mean thickness (2·area/perimeter) is below SLIVER. */
function dropSlivers(mp) {
  return mp.filter((poly) => {
    const ring = poly[0];
    let per = 0;
    for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; per += Math.hypot(b[0] - a[0], b[1] - a[1]); }
    return per > 0 && (2 * multiPolygonArea([poly])) / per >= SLIVER;
  });
}

/**
 * Physics world for a configuration. Floor = destination (frame bottom); walls = frame sides.
 * @param {any} level
 * @param {Transforms} [transforms]
 * @param {{mode?:CollisionMode, exclude?:Set<string>|string[], params?:any}} [opts]
 */
export function buildWorldForLevel(level, transforms = {}, opts = {}) {
  const f = frameOf(level);
  return physics.createWorld({
    width: level.poster.width,
    height: level.poster.height,
    frame: f,
    ball: { x: level.ball.x, y: level.ball.y, r: level.ball.r },
    solids: solidInputs(level, transforms, opts),
    walls: { left: true, right: true, floor: true },
    params: opts.params,
  });
}

/**
 * Win = the ball reached the frame's bottom edge and settled there.
 * @param {any} level
 * @param {{outcome:string, ball:{x:number,y:number}}} run
 */
export function judgeRun(level, run) {
  const f = frameOf(level);
  const destY = level.destination?.y ?? f.y + f.h;
  const onBottom = run.ball.y + level.ball.r >= destY - DEST_TOLERANCE;
  if (run.outcome === 'escaped') return { success: false, reason: 'escaped' };
  if (run.outcome !== 'rest') return { success: false, reason: 'timeout' };
  return onBottom ? { success: true, reason: 'settled-on-destination' } : { success: false, reason: 'stuck' };
}

/**
 * Headless run with the real physics: static configuration, optionally with timed live actions.
 * Action = {t, duration, objectId, to:Pose}: from time t the object moves linearly to `to` over `duration` seconds.
 * @param {any} level
 * @param {{transforms?:Transforms, actions?:any[], mode?:CollisionMode, exclude?:string[], record?:boolean, maxTime?:number}} [opts]
 */
export function simulateLevel(level, opts = {}) {
  const base = { ...startTransforms(level), ...(opts.transforms || {}) };
  const params = opts.maxTime ? { maxTime: opts.maxTime } : undefined;
  const wopts = { mode: opts.mode, exclude: opts.exclude, params };
  const world = buildWorldForLevel(level, base, wopts);
  const actions = (opts.actions || []).slice().sort((a, b) => a.t - b.t);
  let result;
  if (!actions.length) {
    result = physics.runToRest(world, { record: opts.record, recordEvery: 4 });
  } else {
    result = runWithActions(level, world, base, actions, wopts, !!opts.record);
  }
  return { result, judgement: judgeRun(level, result), success: judgeRun(level, result).success };
}

function runWithActions(level, world, base, actions, wopts, record) {
  const p = world.params, b = world.ball;
  const maxSteps = Math.ceil(p.maxTime / p.dt);
  const cur = structuredClone(base);
  /** @type {[number,number][]} */
  const trajectory = record ? [[b.x, b.y]] : [];
  let outcome = 'timeout', n = 0;
  const lastEnd = Math.max(...actions.map((a) => a.t + a.duration));
  let prev = solidInputs(level, cur, wopts);
  while (n < maxSteps) {
    const time = world.time;
    let moved = false;
    for (const a of actions) {
      if (time < a.t || a.done) continue;
      const from = a.from || (a.from = { ...cur[a.objectId] });
      const k = a.duration > 0 ? Math.min(1, (time + p.dt - a.t) / a.duration) : 1;
      cur[a.objectId] = { x: from.x + (a.to.x - from.x) * k, y: from.y + (a.to.y - from.y) * k, rot: from.rot + (a.to.rot - from.rot) * k };
      if (k >= 1) a.done = true;
      moved = true;
    }
    if (moved) prev = syncKinematic(world, solidInputs(level, cur, wopts), prev, p.dt);
    physics.stepWorld(world);
    n++;
    if (record && n % 4 === 0) trajectory.push([b.x, b.y]);
    if (world.escaped) { outcome = 'escaped'; break; }
    if (world.restTime >= p.settleTime && world.time > lastEnd) { outcome = 'rest'; break; }
  }
  for (const a of actions) { delete a.from; delete a.done; }
  return { outcome, ball: { x: b.x, y: b.y, vx: b.vx, vy: b.vy }, trajectory, steps: n, transforms: cur };
}

const STATIC_DT = 1e3;

/**
 * Mirror a new configuration into a running world: rigid shapes move as swept kinematic bodies (real surface velocity);
 * overlap regions and membership changes are replaced with no implied velocity (their surfaces do not move).
 */
export function syncKinematic(world, inputs, prev, dt) {
  const prevById = new Map(prev.map((q) => [q.id, q]));
  const rigid = (q) => q.kind === 'polygon' && prevById.get(q.id)?.kind === 'polygon';
  physics.syncSolids(world, inputs.map((q) => (rigid(q) ? prevById.get(q.id) : q)), STATIC_DT);
  for (const q of inputs) if (rigid(q)) physics.setSolidPose(world, q.id, q.origin, dt);
  return inputs;
}

/** @type {WeakMap<object, {cell:number, map:Map<string, Int32Array>}>} */
const RASTERS = new WeakMap();
function rasterCache(level, cell) {
  let c = RASTERS.get(level);
  if (!c || c.cell !== cell) { c = { cell, map: new Map() }; RASTERS.set(level, c); }
  return c.map;
}

/**
 * Coarse geometric oracle: can a disc of the ball's radius travel from the start to the destination edge
 * through passable space? Conservative toward "yes" (used to prune physics runs and to prove impossibility).
 * @param {any} level
 * @param {Transforms} transforms
 * @param {{mode?:CollisionMode, exclude?:Set<string>|string[], cellR?:number, clearance?:number}} [opts]
 */
export function channelExists(level, transforms, opts = {}) {
  const f = frameOf(level);
  const r = level.ball.r;
  const cell = r * (opts.cellR ?? 0.34);
  const nx = Math.ceil(f.w / cell), ny = Math.ceil(f.h / cell);
  const mode = opts.mode ?? level.collisionMode ?? 'byColour';
  const exclude = new Set(opts.exclude ?? []);
  const shapes = regionShapes(level).filter((o) => !exclude.has(o.id));
  if (shapes.length > 52) throw new Error('channelExists supports at most 52 colliders');
  const lo = new Uint32Array(nx * ny), hi = new Uint32Array(nx * ny);
  const cache = rasterCache(level, cell);
  shapes.forEach((o, k) => {
    const t = transforms[o.id] || o;
    const key = `${o.id}|${t.x}|${t.y}|${t.rot || 0}`;
    let cells = cache.get(key);
    if (!cells) {
      const poly = objectPolygon(o, t);
      const bb = bboxOf(poly);
      const i0 = Math.max(0, Math.floor((bb.x0 - f.x) / cell)), i1 = Math.min(nx - 1, Math.floor((bb.x1 - f.x) / cell));
      const j0 = Math.max(0, Math.floor((bb.y0 - f.y) / cell)), j1 = Math.min(ny - 1, Math.floor((bb.y1 - f.y) / cell));
      const list = [];
      for (let j = j0; j <= j1; j++) {
        const py = f.y + (j + 0.5) * cell;
        for (let i = i0; i <= i1; i++) if (pointInPolygon([f.x + (i + 0.5) * cell, py], poly)) list.push(j * nx + i);
      }
      cells = Int32Array.from(list);
      if (cache.size > 4000) cache.clear();
      cache.set(key, cells);
    }
    const bit = k < 31 ? 1 << k : 1 << (k - 31);
    const arr = k < 31 ? lo : hi;
    for (let q = 0; q < cells.length; q++) arr[cells[q]] |= bit;
  });
  /** @type {Map<number, boolean>} */
  const cls = new Map();
  const solid = new Uint8Array(nx * ny);
  for (let c = 0; c < nx * ny; c++) {
    if (!lo[c] && !hi[c]) continue;
    const key = hi[c] * 2147483648 + lo[c];
    let s = cls.get(key);
    if (s === undefined) {
      const ids = [];
      shapes.forEach((o, k) => { if ((k < 31 ? lo[c] >>> k : hi[c] >>> (k - 31)) & 1) ids.push(o.colourId); });
      s = classifySet(level, ids, mode) === 'solid';
      cls.set(key, s);
    }
    if (s) solid[c] = 1;
  }
  const rr = r * (opts.clearance ?? 0.95);
  const k = Math.ceil(rr / cell);
  const offs = [];
  for (let dj = -k; dj <= k; dj++) for (let di = -k; di <= k; di++) if ((di * di + dj * dj) * cell * cell <= (rr + cell * 0.5) ** 2) offs.push([di, dj]);
  const blocked = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const cx = (i + 0.5) * cell;
      if (cx < rr || cx > f.w - rr) blocked[j * nx + i] = 1;
      if (!solid[j * nx + i]) continue;
      const edge = i === 0 || j === 0 || i === nx - 1 || j === ny - 1 || !solid[j * nx + i - 1] || !solid[j * nx + i + 1] || !solid[(j - 1) * nx + i] || !solid[(j + 1) * nx + i];
      if (!edge) { blocked[j * nx + i] = 1; continue; }
      for (const [di, dj] of offs) {
        const a = i + di, bq = j + dj;
        if (a >= 0 && a < nx && bq >= 0 && bq < ny) blocked[bq * nx + a] = 1;
      }
    }
  }
  const bi = Math.floor((level.ball.x - f.x) / cell), bj = Math.floor((level.ball.y - f.y) / cell);
  /** @type {number[]} */
  const queue = [];
  const seen = new Uint8Array(nx * ny);
  const reach = Math.ceil((r * 0.6) / cell);
  for (let dj = -reach; dj <= reach; dj++) {
    for (let di = -reach; di <= reach; di++) {
      const a = bi + di, bq = bj + dj;
      if (a >= 0 && a < nx && bq >= 0 && bq < ny && !blocked[bq * nx + a]) { seen[bq * nx + a] = 1; queue.push(bq * nx + a); }
    }
  }
  const bottomRow = Math.floor((f.h - rr - cell) / cell);
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    const i = c % nx, j = (c - i) / nx;
    if (j >= bottomRow) return true;
    const nb = [c - 1, c + 1, c - nx, c + nx];
    for (let t = 0; t < 4; t++) {
      const d = nb[t];
      if (d < 0 || d >= nx * ny || seen[d] || blocked[d]) continue;
      if (t < 2 && Math.floor(d / nx) !== j) continue;
      seen[d] = 1;
      queue.push(d);
    }
  }
  return false;
}
