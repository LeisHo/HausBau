// @ts-check
// Per-level mutable player state: live transforms over LevelData.objects, unlimited undo, exact reset.

/** @typedef {{x:number, y:number, rot:number}} Transform */
/** @typedef {Record<string, Transform>} TransformMap */
/** @typedef {{kind:string, ids:string[], before:TransformMap, after:TransformMap}} UndoEntry */
/** @typedef {{transforms:TransformMap, undo:UndoEntry[], runs:number}} PlayerState */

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

  /** Constrain a proposed position for an object (rail + poster bounds). */
  function constrain(id, px, py, rot = transforms[id].rot) {
    const obj = objById.get(id);
    if (obj.rail) return projectOntoRail(obj.rail, original[id], px, py);
    return clampToRect(px, py, shapeExtent(obj, rot), frameOf(level));
  }

  /** Begin a meaningful action on some objects; captures exact before-state. */
  function begin(kind, ids) {
    if (pending) commit();
    /** @type {TransformMap} */
    const before = {};
    for (const id of ids) before[id] = copyT(transforms[id]);
    pending = { kind, before };
  }

  /** Close the action; pushes an undo entry only if something actually changed. */
  function commit() {
    if (!pending) return false;
    const ids = Object.keys(pending.before).filter((id) => !sameT(pending.before[id], transforms[id]));
    const p = pending;
    pending = null;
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
    begin,
    commit,
    cancel,
    setLive,
    undo: undoOne,
    canUndo: () => undo.length > 0 || !!pending,
    reset,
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
