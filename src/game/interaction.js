// @ts-check
// Pointer/keyboard interaction in poster units: hit testing, tap-cycling, drag (rails, bounds), rotation.
import { pointInPolygon, pointPolygonDistance } from '../core/geometry.js';
import { objectWorldPolygon } from './rulesAdapter.js';
import { isMovable, isRotatable, hasV2Role } from './levelState.js';

const DRAG_START_PX = 6;
const ROT_STEP = (5 * Math.PI) / 180;
const ROT_FINE = (1 * Math.PI) / 180;
const WHEEL_COMMIT_MS = 350;

/** Paint/stack order, bottom → top: data order (rev03: every object is a coloured shape). The renderer uses this too. */
export function zOrder(level) {
  return level.objects.slice();
}

/** Only designated interactive geometry is selectable; typography, ball, borders and decor are never objects here. */
export const isSelectable = (o) => (hasV2Role(o) ? o.role === 'movable' : typeof o.interactive === 'boolean' ? o.interactive : !!(o.movable || o.rotatable || o.pivot));
/** Rotation knob (pointer affordance) only for v1 data; v2 rotates by wheel / Q,E / two-finger twist. */
const hasKnob = (o) => !hasV2Role(o) && !!(o.rotatable || o.pivot);

/**
 * Ids of selectable objects containing the point, topmost first.
 * @param {any} level @param {Record<string,{x:number,y:number,rot:number}>} transforms
 * @param {number} px @param {number} py
 * @param {number} [slop] extra radius (poster units) used only when nothing contains the point exactly
 */
export function hitTest(level, transforms, px, py, slop = 0) {
  const order = zOrder(level).filter(isSelectable).reverse();
  const exact = [];
  for (const o of order) if (containsPoint(o, transforms[o.id] || o, px, py)) exact.push(o.id);
  if (exact.length || slop <= 0) return exact;
  let best = null, bestD = slop;
  for (const o of order) {
    const d = pointPolygonDistance([px, py], objectWorldPolygon(o, transforms[o.id] || o));
    if (d < bestD) { bestD = d; best = o.id; }
  }
  return best ? [best] : [];
}

export function containsPoint(obj, t, px, py) {
  if (obj.shape.type === 'circle') return Math.hypot(px - t.x, py - t.y) <= obj.shape.r;
  const c = Math.cos(-t.rot), s = Math.sin(-t.rot);
  const dx = px - t.x, dy = py - t.y;
  return pointInPolygon([dx * c - dy * s, dx * s + dy * c], obj.shape.points);
}

/**
 * Repeated taps at the same point (within tolerance) cycle through the stack under that point only.
 * @param {number} tolerance poster units
 */
export function createTapCycler(tolerance) {
  /** @type {{x:number,y:number,stack:string[],index:number}|null} */
  let last = null;
  return {
    /** @param {number} x @param {number} y @param {string[]} stack topmost first @returns {string|null} */
    tap(x, y, stack) {
      if (!stack.length) { last = null; return null; }
      const same = last && Math.hypot(x - last.x, y - last.y) <= tolerance &&
        last.stack.length === stack.length && last.stack.every((id, i) => id === stack[i]);
      const index = same && last ? (last.index + 1) % stack.length : 0;
      last = { x: same && last ? last.x : x, y: same && last ? last.y : y, stack: stack.slice(), index };
      return stack[index];
    },
    reset() { last = null; },
    setTolerance(t) { tolerance = t; },
  };
}

/** Where the rotation knob sits: above the object's top extent along screen-up, offset by `gap`. */
export function knobAnchor(obj, t, gap) {
  const poly = objectWorldPolygon(obj, t, 24);
  let top = Infinity;
  for (const p of poly) if (p[1] < top) top = p[1];
  return { x: t.x, y: top - gap };
}

/** Angle normalisation to (-PI, PI]. */
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Bind DOM input to the game. All coordinates passed to the game are poster units of the ACTIVE poster.
 * @param {{
 *   target: HTMLElement,
 *   toPoster: (clientX:number, clientY:number) => {x:number,y:number}|null,
 *   pxToPoster: () => number,                 poster units per CSS pixel
 *   getGame: () => {levelState:any, controller:any}|null,
 *   view: { showSelection:(id:string|null, knob:boolean)=>void, setCursor?:(c:string)=>void },
 *   knobGapPx?: number, knobRadiusPx?: number,
 *   rightClickRotate?: boolean,                right-button drag rotates (default true; ver 0 passes false)
 *   isEnabled: () => boolean,
 *   onEvent?: (name:string, data?:any) => void,   audio/feedback events: grab drag drop rotate select
 * }} o
 */
export function attachInteraction(o) {
  const knobGapPx = o.knobGapPx ?? 34;
  const rightRotate = o.rightClickRotate !== false;
  /** @param {any} g @param {string} id */
  const rotatableId = (g, id) => { const ob = g.levelState.object(id); return ob && isRotatable(g.levelState.level, ob) ? id : null; };
  const knobRadiusPx = o.knobRadiusPx ?? 22;
  const cycler = createTapCycler(8);
  /** @type {string|null} */
  let selected = null;
  /** @type {Map<number, {x:number,y:number,cx:number,cy:number,type:string}>} */
  const pointers = new Map();
  /** @type {any} */
  let gesture = null;
  /** @type {any} */
  let wheelTimer = null;
  /** @type {Set<string>} */
  const keysDown = new Set();

  const game = () => o.getGame();
  const emit = (name, data) => o.onEvent?.(name, data);
  let lastDragEmit = 0;
  const editable = () => { const g = game(); return !!g && o.isEnabled() && g.controller.canEdit(); };

  function select(id, knob = true) {
    selected = id;
    const g = game();
    const obj = id && g ? g.levelState.object(id) : null;
    o.view.showSelection(id, !!(knob && obj && hasKnob(obj)));
    if (id) emit('select', { id });
  }
  const hideOutline = () => o.view.showSelection(null, false);

  function knobHit(p) {
    const g = game();
    if (!selected || !g) return false;
    const obj = g.levelState.object(selected);
    if (!obj || !hasKnob(obj)) return false;
    const s = o.pxToPoster();
    const k = knobAnchor(obj, g.levelState.get(selected), knobGapPx * s);
    return Math.hypot(p.x - k.x, p.y - k.y) <= knobRadiusPx * s;
  }

  /** Apply a rotation, re-constraining position so the rotated shape stays in bounds. */
  function applyRot(ls, id, rot) {
    const c = ls.constrainRotation(id, rot);
    ls.setLive(id, { x: c.x, y: c.y, rot: c.rot });
  }

  function onDown(e) {
    if (!o.isEnabled()) return;
    const p = o.toPoster(e.clientX, e.clientY);
    if (!p) return;
    pointers.set(e.pointerId, { x: p.x, y: p.y, cx: e.clientX, cy: e.clientY, cx0: e.clientX, cy0: e.clientY, type: e.pointerType });
    try { o.target.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    e.preventDefault();
    const g = game();
    if (!g) return;

    if (pointers.size === 2) { beginTwist(); return; }
    if (pointers.size > 2) return;

    // Right-button drag rotates the shape under the pointer (mouse only, ver >= 1; same rules as every other rotation).
    if (e.pointerType === 'mouse' && e.button === 2) {
      gesture = { kind: 'void', id: null, pid: e.pointerId, moved: false };
      if (!rightRotate || !editable()) return;
      const stack = hitTest(g.levelState.level, g.levelState.transforms, p.x, p.y);
      const id = (selected && stack.includes(selected) && rotatableId(g, selected)) || stack.find((sid) => rotatableId(g, sid)) || null;
      if (!id) return;
      const t = g.levelState.get(id);
      gesture = { kind: 'rspin', id, pid: e.pointerId, moved: false, a0: Math.atan2(p.y - t.y, p.x - t.x), rot0: t.rot };
      return;
    }

    if (knobHit(p) && editable()) {
      const t = g.levelState.get(selected);
      gesture = { kind: 'knob', id: selected, start: p, a0: Math.atan2(p.y - t.y, p.x - t.x), rot0: t.rot, moved: false, pid: e.pointerId };
      return;
    }
    const slop = e.pointerType === 'touch' ? 10 * o.pxToPoster() : 0;
    const stack = hitTest(g.levelState.level, g.levelState.transforms, p.x, p.y, slop);
    const dragId = selected && stack.includes(selected) ? selected : stack[0] || null;
    gesture = { kind: 'press', id: dragId, stack, start: p, startClient: [e.clientX, e.clientY], moved: false, pid: e.pointerId, slop };
  }

  function onMove(e) {
    const ptr = pointers.get(e.pointerId);
    const p = o.toPoster(e.clientX, e.clientY);
    if (!ptr || !p) {
      if (!pointers.size && o.view.setCursor && o.isEnabled()) hover(p);
      return;
    }
    ptr.x = p.x; ptr.y = p.y; ptr.cx = e.clientX; ptr.cy = e.clientY;
    if (!gesture) return;
    if (gesture.kind === 'twist') { updateTwist(); return; }
    if (gesture.pid !== e.pointerId) return;
    const g = game();
    if (!g) return;
    const ls = g.levelState;

    if (gesture.kind === 'rspin') {
      const t0 = ls.get(gesture.id);
      const a = Math.atan2(p.y - t0.y, p.x - t0.x);
      if (!gesture.moved) {
        if (Math.hypot(e.clientX - ptr.cx0, e.clientY - ptr.cy0) < DRAG_START_PX) return;
        gesture.moved = true; selected = null; hideOutline(); cycler.reset();
        ls.begin('rotate', [gesture.id]);
        emit('grab', { id: gesture.id, kind: 'rotate' });
      }
      applyRot(ls, gesture.id, gesture.rot0 + wrap(a - gesture.a0));
      return;
    }
    if (gesture.kind === 'knob') {
      if (!gesture.moved) { gesture.moved = true; ls.begin('rotate', [gesture.id]); hideOutline(); emit('grab', { id: gesture.id, kind: 'rotate' }); }
      const t = ls.get(gesture.id);
      const a = Math.atan2(p.y - t.y, p.x - t.x);
      applyRot(ls, gesture.id, gesture.rot0 + wrap(a - gesture.a0));
      return;
    }
    if (gesture.kind === 'press' && !gesture.moved) {
      const d = Math.hypot(e.clientX - gesture.startClient[0], e.clientY - gesture.startClient[1]);
      if (d < DRAG_START_PX) return;
      gesture.moved = true;
      hideOutline();
      cycler.reset();
      if (!gesture.id || !editable()) { gesture.kind = 'void'; return; }
      const obj = ls.object(gesture.id);
      const t = ls.get(gesture.id);
      if (isMovable(obj)) {
        gesture.kind = 'drag';
        gesture.offset = { x: t.x - gesture.start.x, y: t.y - gesture.start.y };
        ls.begin('move', [gesture.id]);
        emit('grab', { id: gesture.id, kind: 'move' });
      } else if (isRotatable(ls.level, obj)) {
        gesture.kind = 'spin';
        gesture.a0 = Math.atan2(gesture.start.y - t.y, gesture.start.x - t.x);
        gesture.rot0 = t.rot;
        ls.begin('rotate', [gesture.id]);
        emit('grab', { id: gesture.id, kind: 'rotate' });
      } else gesture.kind = 'void';
      selected = null;
    }
    if (gesture.kind === 'drag') {
      const c = ls.constrain(gesture.id, p.x + gesture.offset.x, p.y + gesture.offset.y);
      ls.setLive(gesture.id, { x: c.x, y: c.y });
      const now = performance.now();
      if (now - lastDragEmit > 90) { lastDragEmit = now; emit('move', { id: gesture.id, x: c.x, y: c.y }); }
    } else if (gesture.kind === 'spin') {
      const t = ls.get(gesture.id);
      applyRot(ls, gesture.id, gesture.rot0 + wrap(Math.atan2(p.y - t.y, p.x - t.x) - gesture.a0));
    }
  }

  function onUp(e) {
    const had = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    try { o.target.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!had || !gesture) return;
    const g = game();
    if (gesture.kind === 'twist') {
      if (pointers.size < 2) { if (g?.levelState.commit()) emit('rotate', { id: gesture.id }); gesture = null; hideOutline(); selected = null; }
      return;
    }
    if (gesture.pid !== e.pointerId) return;
    const cancelled = e.type === 'pointercancel';
    if (gesture.kind === 'press' && !gesture.moved && !cancelled) {
      cycler.setTolerance((had.type === 'touch' ? 12 : 5) * o.pxToPoster());
      const id = cycler.tap(gesture.start.x, gesture.start.y, gesture.stack);
      select(id);
    } else if (gesture.moved) {
      if (cancelled) g?.levelState.cancel(); else if (g?.levelState.commit()) emit(gesture.kind === 'drag' ? 'drop' : 'rotate', { id: gesture.id });
      selected = null;
      hideOutline();
    }
    gesture = null;
  }

  function twistTarget() {
    const g = game();
    if (!g) return null;
    const pts = [...pointers.values()];
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    const pick = (id) => { const ob = id && g.levelState.object(id); return ob && isRotatable(g.levelState.level, ob) ? id : null; };
    if (gesture && gesture.id && pick(gesture.id)) return gesture.id;
    if (pick(selected)) return selected;
    for (const p of [pts[0], mid, pts[1]]) {
      const hit = hitTest(g.levelState.level, g.levelState.transforms, p.x, p.y).find((id) => pick(id));
      if (hit) return hit;
    }
    return null;
  }

  function beginTwist() {
    const g = game();
    if (!g) return;
    if (gesture && gesture.moved && gesture.kind !== 'twist') g.levelState.commit();
    const id = editable() ? twistTarget() : null;
    const pts = [...pointers.values()];
    hideOutline();
    if (!id) { gesture = { kind: 'twist', id: null }; return; }
    g.levelState.begin('rotate', [id]);
    gesture = { kind: 'twist', id, a0: Math.atan2(pts[1].cy - pts[0].cy, pts[1].cx - pts[0].cx), rot0: g.levelState.get(id).rot };
  }

  function updateTwist() {
    const g = game();
    if (!g || !gesture.id || pointers.size < 2) return;
    const pts = [...pointers.values()];
    const a = Math.atan2(pts[1].cy - pts[0].cy, pts[1].cx - pts[0].cx);
    applyRot(g.levelState, gesture.id, gesture.rot0 + wrap(a - gesture.a0));
  }

  function hover(p) {
    const g = game();
    if (!g || !p || !o.view.setCursor) return;
    if (knobHit(p)) { o.view.setCursor('grab'); return; }
    const id = hitTest(g.levelState.level, g.levelState.transforms, p.x, p.y)[0];
    if (!id) { o.view.setCursor('default'); return; }
    const ob = g.levelState.object(id);
    o.view.setCursor(!g.controller.canEdit() ? 'default' : isMovable(ob) ? 'move' : 'grab');
  }

  function rotateBy(id, delta, kind) {
    const g = game();
    if (!g || !editable()) return false;
    const ob = g.levelState.object(id);
    if (!ob || !isRotatable(g.levelState.level, ob)) return false;
    if (!g.levelState.inAction) g.levelState.begin(kind, [id]);
    applyRot(g.levelState, id, g.levelState.get(id).rot + delta);
    return true;
  }

  function onWheel(e) {
    if (!o.isEnabled()) return;
    const g = game();
    const p = o.toPoster(e.clientX, e.clientY);
    if (!g || !p) return;
    const under = hitTest(g.levelState.level, g.levelState.transforms, p.x, p.y)
      .find((id) => isRotatable(g.levelState.level, g.levelState.object(id)));
    const id = under || selected;
    // the page never scrolls or zooms while the wheel is over the poster during play
    if (!id || !editable()) { e.preventDefault(); return; }
    const step = (e.shiftKey ? ROT_FINE : ROT_STEP) * Math.sign(e.deltaY || e.deltaX);
    if (rotateBy(id, step, 'rotate')) {
      e.preventDefault();
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => { if (game()?.levelState.commit()) emit('rotate', { id }); }, WHEEL_COMMIT_MS);
    } else e.preventDefault();
  }

  function onKeyDown(e) {
    if (!o.isEnabled() || !selected) return;
    const tag = /** @type {HTMLElement} */ (e.target)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    const g = game();
    if (!g) return;
    if (k === 'q' || k === 'e') {
      if (rotateBy(selected, (e.shiftKey ? ROT_FINE : ROT_STEP) * (k === 'q' ? -1 : 1), 'rotate')) { keysDown.add(k); e.preventDefault(); }
    } else if (k.startsWith('arrow')) {
      const ob = g.levelState.object(selected);
      if (!isMovable(ob) || !editable()) return;
      const unit = (e.shiftKey ? 10 : 2) * o.pxToPoster();
      const dx = k === 'arrowleft' ? -unit : k === 'arrowright' ? unit : 0;
      const dy = k === 'arrowup' ? -unit : k === 'arrowdown' ? unit : 0;
      if (!g.levelState.inAction) g.levelState.begin('move', [selected]);
      const t = g.levelState.get(selected);
      const c = g.levelState.constrain(selected, t.x + dx, t.y + dy);
      g.levelState.setLive(selected, { x: c.x, y: c.y });
      keysDown.add(k);
      e.preventDefault();
    } else if (k === 'escape') { select(null); }
  }

  function onKeyUp(e) {
    const k = e.key.toLowerCase();
    if (keysDown.delete(k) && keysDown.size === 0 && game()?.levelState.commit()) emit(k === 'q' || k === 'e' ? 'rotate' : 'drop', { id: selected });
  }

  const opts = { passive: false };
  o.target.addEventListener('pointerdown', onDown, opts);
  o.target.addEventListener('pointermove', onMove, opts);
  o.target.addEventListener('pointerup', onUp);
  o.target.addEventListener('pointercancel', onUp);
  o.target.addEventListener('wheel', onWheel, opts);
  const onContextMenu = (e) => { if (rightRotate) e.preventDefault(); };
  o.target.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    get selected() { return selected; },
    select,
    clear() { selected = null; gesture = null; pointers.clear(); cycler.reset(); hideOutline(); },
    /** True while a touch/mouse gesture owns the pointer (so camera panning must not run). */
    busy: () => !!gesture,
    setTapTolerance: (t) => cycler.setTolerance(t),
    dispose() {
      o.target.removeEventListener('pointerdown', onDown);
      o.target.removeEventListener('pointermove', onMove);
      o.target.removeEventListener('pointerup', onUp);
      o.target.removeEventListener('pointercancel', onUp);
      o.target.removeEventListener('wheel', onWheel);
      o.target.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      clearTimeout(wheelTimer);
    },
  };
}
