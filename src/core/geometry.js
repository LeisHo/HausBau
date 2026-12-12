// @ts-check
// 2D geometry helpers in poster units (origin top-left, +y down). Polygons are [[x,y],...] in either winding.
import polygonClipping from 'polygon-clipping';

/** @typedef {[number, number]} Vec */
/** @typedef {Vec[]} Poly */
/** @typedef {{x:number,y:number,w:number,h:number}} Rect */

export const TAU = Math.PI * 2;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const scale = (a, s) => [a[0] * s, a[1] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const len = (a) => Math.hypot(a[0], a[1]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1]);
  return l > 0 ? [a[0] / l, a[1] / l] : [0, 0];
};
export const perp = (a) => [-a[1], a[0]];
export const rotate = (a, ang) => {
  const c = Math.cos(ang), s = Math.sin(ang);
  return [a[0] * c - a[1] * s, a[0] * s + a[1] * c];
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Signed area (positive = counter-clockwise in y-up, i.e. clockwise on screen). */
export function signedArea(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}
export const polygonArea = (poly) => Math.abs(signedArea(poly));

export function polygonCentroid(poly) {
  const A = signedArea(poly);
  if (Math.abs(A) < 1e-9) {
    const n = poly.length || 1;
    return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
  }
  let cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const f = a[0] * b[1] - b[0] * a[1];
    cx += (a[0] + b[0]) * f;
    cy += (a[1] + b[1]) * f;
  }
  return [cx / (6 * A), cy / (6 * A)];
}

/** Local points → world points (rotate about origin, then translate). */
export function transformPoints(pts, x, y, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  return pts.map((p) => [x + p[0] * c - p[1] * s, y + p[0] * s + p[1] * c]);
}

export function circlePolygon(cx, cy, r, segments = 48) {
  const out = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * TAU;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

export const rectPolygon = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

/** Rect polygon rotated about its centre. */
export function rotatedRectPolygon(cx, cy, w, h, rot) {
  return transformPoints([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], cx, cy, rot);
}

export function pointInPolygon(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** @returns {Rect} */
export function polygonBounds(poly) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of poly) {
    if (p[0] < x0) x0 = p[0];
    if (p[1] < y0) y0 = p[1];
    if (p[0] > x1) x1 = p[0];
    if (p[1] > y1) y1 = p[1];
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export const rectsOverlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function rectIntersectionArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

export const offsetRect = (r, d) => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });
export const rectContains = (outer, inner) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

export function isConvex(poly) {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], c = poly[(i + 2) % poly.length];
    const z = cross(sub(b, a), sub(c, b));
    if (Math.abs(z) < 1e-9) continue;
    const s = Math.sign(z);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/** SAT overlap test for two convex polygons. */
export function convexPolygonsIntersect(a, b) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i], p2 = poly[(i + 1) % poly.length];
      const axis = perp(sub(p2, p1));
      let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
      for (const p of a) { const d = dot(p, axis); if (d < aMin) aMin = d; if (d > aMax) aMax = d; }
      for (const p of b) { const d = dot(p, axis); if (d < bMin) bMin = d; if (d > bMax) bMax = d; }
      if (aMax < bMin || bMax < aMin) return false;
    }
  }
  return true;
}

/** Closest point on segment ab to p, and the distance. */
export function closestPointOnSegment(p, a, b) {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 > 0 ? clamp(dot(sub(p, a), ab) / l2, 0, 1) : 0;
  const q = [a[0] + ab[0] * t, a[1] + ab[1] * t];
  return { point: q, t, distance: dist(p, q) };
}

export function segmentDistance(p, a, b) {
  return closestPointOnSegment(p, a, b).distance;
}

/** Distance from point to polygon boundary (0 if on the edge). */
export function pointPolygonDistance(p, poly) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) best = Math.min(best, segmentDistance(p, poly[i], poly[(i + 1) % poly.length]));
  return best;
}

/** True if a circle overlaps a polygon (any winding, convex or not). */
export function circleIntersectsPolygon(cx, cy, r, poly) {
  if (pointInPolygon([cx, cy], poly)) return true;
  return pointPolygonDistance([cx, cy], poly) < r;
}

// polygon-clipping wrappers. Inputs: Poly or MultiPoly ([[ring...]...]); outputs MultiPolygon [[[ring]]].
const asGeom = (p) => (Array.isArray(p[0][0]) ? p : [p]);
export const clipIntersection = (a, b) => polygonClipping.intersection(asGeom(a), asGeom(b));
export const clipUnion = (list) => (list.length ? polygonClipping.union(...list.map(asGeom)) : []);
export const clipDifference = (a, b) => polygonClipping.difference(asGeom(a), asGeom(b));

/** Total area of a polygon-clipping MultiPolygon (outer rings minus holes). */
export function multiPolygonArea(mp) {
  let s = 0;
  for (const poly of mp) poly.forEach((ring, i) => { s += i === 0 ? polygonArea(ring) : -polygonArea(ring); });
  return s;
}

/** Area of overlap between two polygons. */
export function overlapArea(a, b) {
  return multiPolygonArea(clipIntersection(a, b));
}
