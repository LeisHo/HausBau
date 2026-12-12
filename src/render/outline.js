// @ts-check
// Temporary selection outline + rotation knob. Visual feedback only: never touches game state.
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { objectWorldPolygon } from '../game/rulesAdapter.js';
import { knobAnchor } from '../game/interaction.js';
import { pointInPolygon } from '../core/geometry.js';
import { contrastHex } from './colourUtil.js';

const Z = 900;

/**
 * Pick the outline colour with the best worst-case contrast against the object fill and the local background.
 * @param {string[]} candidates hex
 * @param {string[]} against hex
 */
export function pickOutlineColour(candidates, against) {
  let best = candidates[0], bestScore = -1;
  for (const c of candidates) {
    const s = Math.min(...against.map((a) => contrastHex(c, a)));
    if (s > bestScore) { bestScore = s; best = c; }
  }
  return best;
}

/**
 * @param {{ group:THREE.Group, level:any, hex:(id:string|null)=>string, decorPolys:{poly:[number,number][], hex:string}[] }} o
 */
export function createOutline(o) {
  const root = new THREE.Group();
  root.visible = false;
  o.group.add(root);
  const style = o.level.style?.outline || { width: 2, dash: 0 };
  const dash = Array.isArray(style.dash) ? style.dash[0] : style.dash || 0;

  const halo = new LineMaterial({ color: 0xffffff, linewidth: (style.width || 2) + 3, transparent: true, opacity: 0.55, depthTest: false });
  const line = new LineMaterial({ color: 0x000000, linewidth: style.width || 2, dashed: dash > 0, dashSize: dash || 1, gapSize: dash * 0.7 || 1, depthTest: false });
  const haloLine = new Line2(new LineGeometry(), halo);
  const mainLine = new Line2(new LineGeometry(), line);
  haloLine.renderOrder = Z; mainLine.renderOrder = Z + 1;
  root.add(haloLine, mainLine);

  const knob = new THREE.Group();
  const stemGeo = new LineGeometry();
  const stem = new Line2(stemGeo, new LineMaterial({ color: 0x000000, linewidth: Math.max(1.5, (style.width || 2) * 0.75), depthTest: false }));
  stem.renderOrder = Z + 1;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, side: THREE.DoubleSide }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.78, 1, 48), new THREE.MeshBasicMaterial({ color: 0x000000, depthTest: false, side: THREE.DoubleSide }));
  const arc = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.5, 32, 1, Math.PI * 0.15, Math.PI * 1.45), new THREE.MeshBasicMaterial({ color: 0x000000, depthTest: false, side: THREE.DoubleSide }));
  const tip = new THREE.Mesh(arrowHead(), /** @type {any} */ (arc.material));
  disc.renderOrder = Z + 2; ring.renderOrder = Z + 3; arc.renderOrder = Z + 3; tip.renderOrder = Z + 3;
  knob.add(disc, ring, arc, tip);
  root.add(stem, knob);

  /** @type {string|null} */
  let id = null;
  let showKnob = false;

  function colourFor(obj, t) {
    const fill = obj.kind === 'gel' || obj.colourId ? o.hex(obj.colourId) : o.hex(o.level.palette.ink);
    let bg = o.hex(o.level.palette.background);
    for (let i = o.decorPolys.length - 1; i >= 0; i--) if (pointInPolygon([t.x, t.y], o.decorPolys[i].poly)) { bg = o.decorPolys[i].hex; break; }
    const cands = [o.hex(o.level.palette.ink), o.hex(o.level.palette.paper), '#111111', '#f6f4ef'];
    const c = pickOutlineColour(cands, [fill, bg]);
    return { c, halo: contrastHex(c, '#000000') > contrastHex(c, '#ffffff') ? '#000000' : '#ffffff' };
  }

  return {
    root,
    show(nextId, knobOn) { id = nextId; showKnob = !!knobOn; root.visible = !!id; },
    hide() { id = null; root.visible = false; },
    get id() { return id; },
    /**
     * @param {any} levelState
     * @param {number} unitsPerPx
     * @param {number} vw @param {number} vh viewport CSS px (LineMaterial resolution)
     * @param {number} dpr
     */
    update(levelState, unitsPerPx, vw, vh, dpr) {
      if (!id) return;
      const obj = levelState.object(id), t = levelState.get(id);
      if (!obj || !t) { this.hide(); return; }
      const pad = 4 * unitsPerPx;
      const poly = inflate(objectWorldPolygon(obj, t, 64), t, pad);
      const flat = [];
      for (const p of poly.concat([poly[0]])) flat.push(p[0], p[1], 0);
      for (const l of [haloLine, mainLine]) {
        l.geometry.dispose();
        l.geometry = new LineGeometry();
        l.geometry.setPositions(flat);
        l.computeLineDistances();
      }
      const { c, halo: hc } = colourFor(obj, t);
      const res = new THREE.Vector2(vw * dpr, vh * dpr);
      for (const m of [halo, line, /** @type {any} */ (stem.material)]) { m.resolution.copy(res); }
      line.color.set(c); halo.color.set(hc);
      line.dashSize = dash * unitsPerPx * 4 || 1; line.gapSize = dash * unitsPerPx * 3 || 1;
      line.needsUpdate = true;

      knob.visible = stem.visible = showKnob;
      if (showKnob) {
        const k = knobAnchor(obj, t, 34 * unitsPerPx);
        const r = 13 * unitsPerPx;
        knob.position.set(k.x, k.y, 0);
        knob.scale.set(r, -r, 1);
        /** @type {any} */ (ring.material).color.set(c);
        /** @type {any} */ (arc.material).color.set(c);
        /** @type {any} */ (disc.material).color.set(hc === '#000000' ? '#f6f4ef' : '#151515');
        stem.geometry.dispose();
        stem.geometry = new LineGeometry();
        stem.geometry.setPositions([k.x, k.y + r, 0, k.x, k.y + 34 * unitsPerPx - pad - 2 * unitsPerPx, 0]);
        /** @type {any} */ (stem.material).color.set(c);
      }
    },
    dispose() {
      root.traverse((ob) => {
        const m = /** @type {any} */ (ob);
        m.geometry?.dispose();
        m.material?.dispose?.();
      });
      root.removeFromParent();
    },
  };
}

/** Push polygon points away from the object centre by `d` (good enough for convex and mildly concave shapes). */
function inflate(poly, t, d) {
  return poly.map(([x, y]) => {
    const dx = x - t.x, dy = y - t.y, l = Math.hypot(dx, dy) || 1;
    return [x + (dx / l) * d, y + (dy / l) * d];
  });
}

function arrowHead() {
  const a = Math.PI * 0.15;
  const cx = Math.cos(a) * 0.43, cy = Math.sin(a) * 0.43;
  const s = new THREE.Shape();
  s.moveTo(cx - 0.17, cy);
  s.lineTo(cx + 0.17, cy);
  s.lineTo(cx, cy - 0.22);
  s.closePath();
  return new THREE.ShapeGeometry(s);
}
