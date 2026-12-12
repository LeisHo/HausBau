// @ts-check
// Camera rig over the archive wall: view = {x, y (world, y up), h (visible world height)}; eased, interruptible moves.

/** Smooth ease-in-out (cubic). */
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * @param {import('three').OrthographicCamera} cam
 */
export function createCameraRig(cam) {
  const view = { x: 0, y: 0, h: 1 };
  let aspect = 1;
  /** @type {{from:{x:number,y:number,h:number}, to:{x:number,y:number,h:number}, t:number, ms:number, done?:()=>void}|null} */
  let anim = null;

  function apply() {
    const halfH = view.h / 2, halfW = halfH * aspect;
    cam.left = -halfW; cam.right = halfW; cam.top = halfH; cam.bottom = -halfH;
    cam.position.x = view.x; cam.position.y = view.y;
    cam.updateProjectionMatrix();
  }

  return {
    view,
    get aspect() { return aspect; },
    get animating() { return !!anim; },
    setAspect(a) { aspect = a; apply(); },
    /** Jump without animation (cancels any move). */
    set(v) { anim = null; Object.assign(view, v); apply(); },
    /**
     * Ease to a view. Starting a new move interrupts the old one from wherever it currently is.
     * Long-distance pans zoom out slightly mid-way so the move reads as travel along the wall.
     */
    moveTo(to, ms = 1400, done, { arc = 0 } = {}) {
      if (anim?.done && anim.done !== done) anim.done = undefined;
      anim = { from: { ...view }, to: { ...to }, t: 0, ms: Math.max(1, ms), done, arc };
    },
    cancel() { anim = null; },
    update(dtMs) {
      if (!anim) return;
      anim.t = Math.min(1, anim.t + dtMs / anim.ms);
      const k = easeInOut(anim.t);
      const lift = /** @type {any} */ (anim).arc ? Math.sin(Math.PI * anim.t) * /** @type {any} */ (anim).arc : 0;
      view.x = anim.from.x + (anim.to.x - anim.from.x) * k;
      view.y = anim.from.y + (anim.to.y - anim.from.y) * k;
      view.h = (anim.from.h + (anim.to.h - anim.from.h) * k) * (1 + lift);
      apply();
      if (anim.t >= 1) { const d = anim.done; anim = null; d?.(); }
    },
    /** World units per CSS pixel at the current zoom. */
    unitsPerPx(viewportH) { return view.h / viewportH; },
    /** CSS pixel → world (y up). */
    screenToWorld(px, py, vw, vh) {
      return { x: view.x + (px / vw - 0.5) * view.h * aspect, y: view.y - (py / vh - 0.5) * view.h };
    },
    /** World (y up) → CSS pixel. */
    worldToScreen(wx, wy, vw, vh) {
      return { x: ((wx - view.x) / (view.h * aspect) + 0.5) * vw, y: (0.5 - (wy - view.y) / view.h) * vh };
    },
    /** View that fits a world rect with a margin fraction around it. */
    fitRect(cx, cy, w, h, margin = 0.06) {
      const needH = Math.max(h, w / aspect) * (1 + margin * 2);
      return { x: cx, y: cy, h: needH };
    },
  };
}
