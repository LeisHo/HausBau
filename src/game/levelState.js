// @ts-check
// Per-level mutable player state: live transforms over LevelData.objects, unlimited undo, exact reset.
// Placement rules (prompt v2 1.6): frame clamp per axis, same-colour shapes never overlap (stop at contact, slide), nothing
// may overlap or enclose the ball's start.
import { circlePolygon, isConvex, overlapArea, pointInPolygon, pointPolygonDistance, polygonBounds } from '../core/geometry.js';
import { OVERLAP_EPS, ROTATION_FROM } from './config.js';

/** @typedef {{x:number, y:number, rot:number}} Transform */
/** @typedef {Record<string, Transform>} TransformMap */
/** @typedef {{kind:string, ids:string[], before:TransformMap, after:TransformMap}} UndoEntry */
/** @typedef {{transforms:TransformMap, undo:UndoEntry[], runs:number}} PlayerState */

const SWEEP_STEP = 4; // poster units between collision samples while dragging (judgement call; thinner shapes than this are not generated)
const SWEEP_ANGLE = 0.03; // radians between samples while rotating
const copyT = (t) => ({ x: t.x, y: t.y, rot: t.rot });
const sameT = (a, b) => a.x === b.x && a.y === b.y && a.rot === b.rot;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** @param {any} level @returns {TransformMap} */
export function startTransforms(level) {
  /** @type {TransformMap} */
  const out = {};
  for (const o of level.objects) out[o.id] = { x: o.x, y: o.y, rot: o.rot || 0 };
  return out;
}

/**
 * Rail projection: translation is start + t*(ax,ay), t clamped to [min,max].
 * @param {{ax:number, ay:number, min:number, max:number}} rail
 * @param {{x:number,y:number}} origin  the generated start position
 * @param {number} px @param {number} py proposed position
 */
export function projectOntoRail(rail, origin, px, py) {
  const l2 = rail.ax * rail.ax + rail.ay * rail.ay;
  let t = l2 > 0 ? ((px - origin.x) * rail.ax + (py - origin.y) * rail.ay) / l2 : 0;
  t = Math.min(rail.max, Math.max(rail.min, t));
  return { x: origin.x + t * rail.ax, y: origin.y + t * rail.ay, t };
}

/**
 * Keep an object's bounds inside a rect (the playable frame). `extent` = {x0,y0,x1,y1} of the object's shape
 * relative to its own position (so it depends on rotation). Objects larger than the rect are centred on it.
 * @param {{x:number,y:number,w:number,h:number}} r
 */
export function clampToRect(px, py, extent, r) {
  const minX = r.x - extent.x0, maxX = r.x + r.w - extent.x1;
  const minY = r.y - extent.y0, maxY = r.y + r.h - extent.y1;
  const cx = minX <= maxX ? Math.min(maxX, Math.max(minX, px)) : r.x + r.w / 2;
  const cy = minY <= maxY ? Math.min(maxY, Math.max(minY, py)) : r.y + r.h / 2;
  return { x: cx, y: cy };
}

/** Role helpers: v2 data has `role`; v1 data has movable/rotatable/pivot flags. */
export const hasV2Role = (o) => o.role === 'movable' || o.role === 'fixed' || o.role === 'decorative';
export const isMovable = (o) => (hasV2Role(o) ? o.role === 'movable' : !!o.movable);
export const rotationAllowed = (level) => (level.schema >= 2 ? (level.level ?? 0) >= ROTATION_FROM : true);
export const isRotatable = (level, o) => (hasV2Role(o) ? o.role === 'movable' && o.rotatable !== false && rotationAllowed(level) : !!(o.rotatable || o.pivot));
/** Objects that take part in same-colour collision (everything but decorative elements). */
const collides = (o) => o.role !== 'decorative' && o.kind !== 'gel';

function worldPoly(obj, t) {
  if (obj.shape.type === 'circle') return circlePolygon(t.x, t.y, obj.shape.r, 40);
  const c = Math.cos(t.rot), s = Math.sin(t.rot);
  return obj.shape.points.map(([x, y]) => [t.x + x * c - y * s, t.y + x * s + y * c]);
}

/** Penetration-based SAT: true when two convex polygons overlap by more than eps. */
function satOverlap(a, b, eps) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i], p2 = poly[(i + 1) % poly.length];
      let ax = p2[1] - p1[1], ay = p1[0] - p2[0];
      const l = Math.hypot(ax, ay);
      if (l < 1e-9) continue;
      ax /= l; ay /= l;
      let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
      for (const p of a) { const d = p[0] * ax + p[1] * ay; if (d < aMin) aMin = d; if (d > aMax) aMax = d; }
      for (const p of b) { const d = p[0] * ax + p[1] * ay; if (d < bMin) bMin = d; if (d > bMax) bMax = d; }
      if (Math.min(aMax, bMax) - Math.max(aMin, bMin) <= eps) return false;
    }
  }
  return true;
}

/** Playable frame of a level (rev03), or the whole poster for older data. */
export const frameOf = (level) => level.frame || { x: 0, y: 0, w: level.poster.width, h: level.poster.height };

/** Local-space extent of an object's shape at a rotation (relative to its position). */
export function shapeExtent(obj, rot) {
  if (obj.shape.type === 'circle') { const r = obj.shape.r; return { x0: -r, y0: -r, x1: r, y1: r }; }
  const c = Math.cos(rot), s = Math.sin(rot);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [lx, ly] of obj.shape.points) {
    const x = lx * c - ly * s, y = lx * s + ly * c;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

/**
 * @param {any} level LevelData
 * @param {Partial<PlayerState>|null} [saved]
 */
export function createLevelState(level, saved = null) {
  const original = startTransforms(level);
  const objById = new Map(level.objects.map((o) => [o.id, o]));
  const convexCache = new Map();
  const isConvexObj = (o) => {
    let v = convexCache.get(o.id);
    if (v === undefined) { v = o.shape.type === 'circle' || isConvex(o.shape.points); convexCache.set(o.id, v); }
    return v;
  };
  const ballStart = level.ball ? { x: level.ball.x, y: level.ball.y, r: level.ball.r } : null;
  /** Other same-colour shapes overlapped at the start of the current gesture (grandfathered so a bad generated layout cannot trap a shape). */
  let ignore = new Set();
  let ignoreBall = false;
  /** @type {TransformMap} */
  let transforms = cloneMap(original);
  /** @type {UndoEntry[]} */
  let undo = [];
  let runs = 0;
  /** @type {Set<(why:string)=>void>} */
  const listeners = new Set();
  /** @type {{kind:string, before:TransformMap}|null} */
  let pending = null;

  if (saved) deserialise(saved);

  function cloneMap(m) {
    /** @type {TransformMap} */
    const out = {};
    for (const k of Object.keys(m)) out[k] = copyT(m[k]);
    return out;
  }
  const emit = (why) => { for (const fn of listeners) fn(why); };

  function pairOverlap(a, ta, polyA, b, tb) {
    const polyB = worldPoly(b, tb);
    const ba = polygonBounds(polyA), bb = polygonBounds(polyB);
    if (ba.x + ba.w <= bb.x + OVERLAP_EPS || bb.x + bb.w <= ba.x + OVERLAP_EPS || ba.y + ba.h <= bb.y + OVERLAP_EPS || bb.y + bb.h <= ba.y + OVERLAP_EPS) return false;
    if (isConvexObj(a) && isConvexObj(b)) return satOverlap(polyA, polyB, OVERLAP_EPS);
    return overlapArea(polyA, polyB) > OVERLAP_EPS;
  }
  const hitsBall = (poly) => !!ballStart && (pointInPolygon([ballStart.x, ballStart.y], poly) || pointPolygonDistance([ballStart.x, ballStart.y], poly) < ballStart.r - OVERLAP_EPS);

  /** Ids of same-colour shapes the object would overlap at pose t (excluding the grandfathered set). */
  function overlapsAt(id, t, honourIgnore = true) {
    const obj = objById.get(id);
    if (!collides(obj) || !obj.colourId) return [];
    const poly = worldPoly(obj, t);
    const out = [];
    for (const o of level.objects) {
      if (o.id === id || !collides(o) || o.colourId !== obj.colourId) continue;
      if (honourIgnore && ignore.has(o.id)) continue;
      if (pairOverlap(obj, t, poly, o, transforms[o.id])) out.push(o.id);
    }
    return out;
  }

  /** True when pose t is legal: no same-colour overlap, clear of the ball start (grandfathering applied). */
  function poseValid(id, t) {
    const obj = objById.get(id);
    if (!collides(obj)) return true;
    if (!ignoreBall && hitsBall(worldPoly(obj, t))) return false;
    return overlapsAt(id, t).length === 0;
  }

  /** Furthest valid point along a→b (a assumed valid): swept in small steps so a fast drag cannot hop over a shape, then bisected. */
  function along(id, a, b, rot) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d < 1e-9) return { x: a.x, y: a.y };
    const n = Math.min(240, Math.max(1, Math.ceil(d / SWEEP_STEP)));
    const at = (m) => ({ x: a.x + (b.x - a.x) * m, y: a.y + (b.y - a.y) * m });
    let lo = 0;
    for (let i = 1; i <= n; i++) {
      const m = i / n;
      if (!poseValid(id, { ...at(m), rot })) {
        let l = lo, h = m;
        for (let k = 0; k < 12; k++) { const mid = (l + h) / 2; if (poseValid(id, { ...at(mid), rot })) l = mid; else h = mid; }
        return at(l);
      }
      lo = m;
    }
    return b;
  }

  /** Constrain a proposed position: rail, frame clamp (per axis), same-colour contact (stop and slide), ball start. */
  function constrain(id, px, py, rot = transforms[id].rot) {
    const obj = objById.get(id);
    const from = { x: transforms[id].x, y: transforms[id].y };
    if (obj.rail) {
      const to = projectOntoRail(obj.rail, original[id], px, py);
      return along(id, from, to, rot);
    }
    const to = clampToRect(px, py, shapeExtent(obj, rot), frameOf(level));
    if (!collides(obj)) return to;
    const dist = (p) => Math.hypot(p.x - to.x, p.y - to.y);
    const direct = along(id, from, to, rot);
    const ax = along(id, from, { x: to.x, y: from.y }, rot);
    const axy = along(id, ax, { x: ax.x, y: to.y }, rot);
    const ay = along(id, from, { x: from.x, y: to.y }, rot);
    const ayx = along(id, ay, { x: to.x, y: ay.y }, rot);
    let best = direct;
    for (const c of [axy, ayx]) if (dist(c) < dist(best)) best = c;
    return best;
  }

  /** Rotation to rot, re-clamped into the frame; stops at contact (bisection on the angle) when it would overlap. */
  function constrainRotation(id, rot) {
    const obj = objById.get(id);
    const t = transforms[id];
    const fit = (r) => (obj.rail ? { x: t.x, y: t.y } : clampToRect(t.x, t.y, shapeExtent(obj, r), frameOf(level)));
    const full = fit(rot);
    if (!collides(obj)) return { ...full, rot };
    const n = Math.min(240, Math.max(1, Math.ceil(Math.abs(rot - t.rot) / SWEEP_ANGLE)));
    const rotAt = (m) => t.rot + (rot - t.rot) * m;
    let lo = 0;
    for (let i = 1; i <= n; i++) {
      const m = i / n;
      if (!poseValid(id, { ...fit(rotAt(m)), rot: rotAt(m) })) {
        let l = lo, h = m;
        for (let k = 0; k < 12; k++) { const mid = (l + h) / 2; if (poseValid(id, { ...fit(rotAt(mid)), rot: rotAt(mid) })) l = mid; else h = mid; }
        return { ...fit(rotAt(l)), rot: rotAt(l) };
      }
      lo = m;
    }
    return { ...full, rot };
  }

  /** Begin a meaningful action on some objects; captures exact before-state. */
  function begin(kind, ids) {
    if (pending) commit();
    /** @type {TransformMap} */
    const before = {};
    for (const id of ids) before[id] = copyT(transforms[id]);
    pending = { kind, before };
    ignore = new Set();
    ignoreBall = false;
    for (const id of ids) {
      for (const o of overlapsAt(id, transforms[id], false)) ignore.add(o);
      const obj = objById.get(id);
      if (collides(obj) && hitsBall(worldPoly(obj, transforms[id]))) ignoreBall = true;
    }
  }

  /** Close the action; pushes an undo entry only if something actually changed. */
  function commit() {
    if (!pending) return false;
    for (const id of Object.keys(pending.before)) {
      if (!sameT(pending.before[id], transforms[id]) && !poseValid(id, transforms[id])) transforms[id] = copyT(pending.before[id]);
    }
    const ids = Object.keys(pending.before).filter((id) => !sameT(pending.before[id], transforms[id]));
    const p = pending;
    pending = null;
    ignore = new Set();
    ignoreBall = false;
    if (!ids.length) return false;
    /** @type {UndoEntry} */
    const entry = { kind: p.kind, ids, before: {}, after: {} };
    for (const id of ids) { entry.before[id] = p.before[id]; entry.after[id] = copyT(transforms[id]); }
    undo.push(entry);
    emit('action');
    return true;
  }

  /** Abandon an in-flight action, restoring its before-state. */
  function cancel() {
    if (!pending) return;
    for (const id of Object.keys(pending.before)) transforms[id] = copyT(pending.before[id]);
    pending = null;
    emit('cancel');
  }

  /** Live update during a gesture (no undo entry until commit). */
  function setLive(id, t) {
    const cur = transforms[id];
    if (!cur) return;
    transforms[id] = { x: isNum(t.x) ? t.x : cur.x, y: isNum(t.y) ? t.y : cur.y, rot: isNum(t.rot) ? t.rot : cur.rot };
    emit('live');
  }

  function undoOne() {
    if (pending) cancel();
    const e = undo.pop();
    if (!e) return false;
    for (const id of e.ids) transforms[id] = copyT(e.before[id]);
    emit('undo');
    return true;
  }

  function reset() {
    pending = null;
    transforms = cloneMap(original);
    undo = [];
    emit('reset');
  }

  function applyTransforms(map, why = 'apply') {
    pending = null;
    transforms = cloneMap(original);
    for (const id of Object.keys(map || {})) if (transforms[id] && map[id]) transforms[id] = copyT(map[id]);
    emit(why);
  }

  /** @returns {PlayerState} */
  function serialise() {
    return { transforms: cloneMap(transforms), undo: undo.map((e) => ({ kind: e.kind, ids: e.ids.slice(), before: cloneMap(e.before), after: cloneMap(e.after) })), runs };
  }

  /** Tolerant restore: unknown ids and malformed entries are dropped. */
  function deserialise(s) {
    transforms = cloneMap(original);
    for (const [id, t] of Object.entries(s.transforms || {})) {
      if (transforms[id] && t && isNum(t.x) && isNum(t.y) && isNum(t.rot)) transforms[id] = copyT(t);
    }
    undo = [];
    for (const e of Array.isArray(s.undo) ? s.undo : []) {
      if (!e || !Array.isArray(e.ids) || !e.before) continue;
      const ids = e.ids.filter((id) => transforms[id] && e.before[id] && isNum(e.before[id].x));
      if (!ids.length) continue;
      /** @type {UndoEntry} */
      const entry = { kind: String(e.kind || 'move'), ids, before: {}, after: {} };
      for (const id of ids) { entry.before[id] = copyT(e.before[id]); entry.after[id] = copyT((e.after && e.after[id]) || e.before[id]); }
      undo.push(entry);
    }
    runs = Number.isInteger(s.runs) ? /** @type {number} */ (s.runs) : 0;
  }

  return {
    level,
    original,
    get transforms() { return transforms; },
    get undoDepth() { return undo.length; },
    get runs() { return runs; },
    get inAction() { return !!pending; },
    object: (id) => objById.get(id),
    get: (id) => transforms[id],
    constrain,
    constrainRotation,
    poseValid: (id, t) => poseValid(id, t || transforms[id]),
    begin,
    commit,
    cancel,
    setLive,
    undo: undoOne,
    canUndo: () => undo.length > 0 || !!pending,
    reset,
    /** Return every shape to its generated start as ONE undoable action (RESET_RESTORES_SHAPES). */
    resetShapesAction() {
      const ids = Object.keys(original).filter((id) => !sameT(original[id], transforms[id]));
      if (!ids.length) return false;
      begin('reset', ids);
      for (const id of ids) transforms[id] = copyT(original[id]);
      emit('live');
      return commit();
    },
    isPristine: () => level.objects.every((o) => sameT(transforms[o.id], original[o.id])),
    snapshot: () => cloneMap(transforms),
    restore: (m) => applyTransforms(m, 'restore'),
    applyTransforms,
    countRun() { runs++; },
    serialise,
    deserialise: (s) => { deserialise(s); emit('restore'); },
    /** @param {(why:string)=>void} fn */
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
