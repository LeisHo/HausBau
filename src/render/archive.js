// @ts-check
import { TUNABLES } from '../devpanel/tunables.js';
// Poster wall: left-to-right, top-to-bottom grid in world units; grid framing, vertical panning, tap-to-frame.

/**
 * Columns for the archive grid, driven by legibility (minimum on-screen poster width) with device caps.
 * @param {number} vw CSS px @param {number} vh CSS px @param {number} posterAspect width/height
 */
export function archiveColumns(vw, vh, posterAspect) {
  const short = Math.min(vw, vh);
  const device = short < 600 ? 'mobile' : short < 1000 && Math.max(vw, vh) < 1400 ? 'tablet' : 'desktop';
  const maxCols = device === 'mobile' ? 5 : device === 'tablet' ? 6 : 8;
  const minThumbW = (device === 'mobile' ? 64 : device === 'tablet' ? 110 : 140) * Math.max(0.75, Math.min(1.3, posterAspect));
  const usable = vw * 0.92;
  const cols = Math.floor(usable / (minThumbW * 1.14));
  return { cols: Math.max(2, Math.min(maxCols, cols)), device, maxCols };
}

/**
 * @param {{posterW:number, posterH:number, cols:number, gapFrac?:number}} o
 */
export function archiveLayout(o) {
  const gap = Math.max(o.posterW, o.posterH) * (o.gapFrac ?? 0.14);
  const cols = Math.max(1, o.cols);
  const stepX = o.posterW + gap, stepY = o.posterH + gap;
  return {
    cols, gap, stepX, stepY,
    /** World top-left (y up) of poster `index` (0-based). */
    cellOf(index) {
      const col = index % cols, row = Math.floor(index / cols);
      return { x: col * stepX, y: -row * stepY, col, row };
    },
    centreOf(index) {
      const c = this.cellOf(index);
      return { x: c.x + o.posterW / 2, y: c.y - o.posterH / 2 };
    },
    rows: (count) => Math.max(1, Math.ceil(count / cols)),
    gridWidth: () => cols * o.posterW + (cols - 1) * gap,
    gridHeight(count) { const r = this.rows(count); return r * o.posterH + (r - 1) * gap; },
    /** Index of the poster under a world point, or -1 (gaps don't count). */
    indexAt(wx, wy, count) {
      const col = Math.floor(wx / stepX), row = Math.floor(-wy / stepY);
      if (col < 0 || col >= cols || row < 0) return -1;
      const lx = wx - col * stepX, ly = -wy - row * stepY;
      if (lx > o.posterW || ly > o.posterH) return -1;
      const i = row * cols + col;
      return i < count ? i : -1;
    },
  };
}

/**
 * Camera view showing the whole grid width, plus vertical scroll limits (view.y range) at that zoom.
 * Grid occupies world y in [-gridHeight, 0].
 * @param {ReturnType<typeof archiveLayout>} layout @param {number} count @param {number} aspect viewport w/h
 */
export function gridView(layout, count, aspect) {
  const margin = layout.gap * TUNABLES.archivePadding;
  const h = (layout.gridWidth() + margin * 2) / aspect;
  const yMax = margin - h / 2;
  const yMin = Math.min(yMax, -layout.gridHeight(count) - margin + h / 2);
  return { x: layout.gridWidth() / 2, h, yMin, yMax };
}

/**
 * Pointer input for the archive wall: drag to pan vertically (with inertia), wheel to scroll, tap to pick a poster.
 * @param {{
 *   target:HTMLElement,
 *   isActive:()=>boolean,
 *   unitsPerPx:()=>number,
 *   scrollBy:(dyWorld:number)=>void,
 *   pick:(clientX:number, clientY:number)=>void,
 *   onDragStart?:()=>void,
 * }} o
 */
export function attachArchiveInput(o) {
  const TAP_PX = 8;
  /** @type {{id:number, y0:number, x0:number, y:number, t:number, moved:boolean}|null} */
  let drag = null;
  let velocity = 0;
  const samples = [];

  function down(e) {
    if (!o.isActive() || drag) return;
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, y: e.clientY, t: performance.now(), moved: false };
    velocity = 0;
    samples.length = 0;
    try { o.target.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    e.preventDefault();
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > TAP_PX) { drag.moved = true; o.onDragStart?.(); }
    if (drag.moved) {
      o.scrollBy(dy * o.unitsPerPx());
      const now = performance.now();
      samples.push({ dy, dt: now - drag.t });
      if (samples.length > 5) samples.shift();
      drag.t = now;
    }
    drag.y = e.clientY;
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && e.type === 'pointerup') o.pick(e.clientX, e.clientY);
    else if (drag.moved) {
      const tot = samples.reduce((s, x) => s + x.dy, 0), dt = samples.reduce((s, x) => s + x.dt, 0);
      velocity = dt > 0 ? tot / dt : 0; // px per ms
    }
    drag = null;
  }
  function wheel(e) {
    if (!o.isActive()) return;
    e.preventDefault();
    velocity = 0;
    o.scrollBy(-e.deltaY * (e.deltaMode === 1 ? 16 : 1) * o.unitsPerPx());
  }
  o.target.addEventListener('pointerdown', down);
  o.target.addEventListener('pointermove', move);
  o.target.addEventListener('pointerup', up);
  o.target.addEventListener('pointercancel', up);
  o.target.addEventListener('wheel', wheel, { passive: false });
  return {
    get dragging() { return !!drag; },
    /** Inertial glide after a flick. */
    update(dtMs) {
      if (drag || Math.abs(velocity) < 0.01) { if (!drag) velocity = 0; return; }
      o.scrollBy(velocity * dtMs * o.unitsPerPx());
      velocity *= Math.pow(0.0035, dtMs / 1000);
    },
    stop() { velocity = 0; drag = null; },
    dispose() {
      o.target.removeEventListener('pointerdown', down);
      o.target.removeEventListener('pointermove', move);
      o.target.removeEventListener('pointerup', up);
      o.target.removeEventListener('pointercancel', up);
      o.target.removeEventListener('wheel', wheel);
    },
  };
}
