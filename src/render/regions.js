// @ts-check
// Overlap arrangement: split the union of shapes into regions, each tagged with the exact set of gels covering it.
// Colour per region comes from an injected `regionColour(gels)` (rulesAdapter), never decided here.
import { clipIntersection, clipDifference, multiPolygonArea } from '../core/geometry.js';

const MIN_AREA = 1e-3;

/**
 * @param {{id:string, polygon:[number,number][]}[]} gels  world polygons of the shapes, in paint order
 * @returns {{ids:string[], mp:any}[]}  regions covering the gels' union with no overlaps between regions
 */
export function computeArrangement(gels) {
  /** @type {{ids:string[], mp:any}[]} */
  let regions = [];
  for (const g of gels) {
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

/**
 * Attach colours. Regions with the same covering SET share one colour lookup.
 * @param {{ids:string[], mp:any}[]} regions
 * @param {Map<string, any>} byId
 * @param {(shapes:any[]) => {hex:string, colourId?:string|null}|null} regionColour
 */
export function colourRegions(regions, byId, regionColour) {
  /** @type {Map<string, {hex:string, colourId:string|null}|null>} */
  const cache = new Map();
  return regions.map((r) => {
    const key = [...new Set(r.ids)].sort().join('|');
    if (!cache.has(key)) {
      const c = regionColour(r.ids.map((id) => byId.get(id)).filter(Boolean));
      cache.set(key, c ? { hex: c.hex, colourId: c.colourId ?? null } : null);
    }
    const c = cache.get(key);
    return { ...r, key, hex: c ? c.hex : null, colourId: c ? c.colourId : null };
  });
}

/**
 * Throttled recompute: call `invalidate()` from state changes, `flush()` once per frame.
 * @param {() => void} recompute
 */
export function createRegionUpdater(recompute) {
  let dirty = true;
  return {
    invalidate() { dirty = true; },
    flush() { if (!dirty) return false; dirty = false; recompute(); return true; },
    get dirty() { return dirty; },
  };
}
