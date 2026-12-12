// @ts-check
// Candidate scoring: graphic-design quality and gameplay-readiness of a composition.
import { getColour } from '../colour/colourIndex.js';
import { circlePolygon, clipUnion, clipIntersection, multiPolygonArea, polygonArea, polygonCentroid } from '../core/geometry.js';
import { rectPoly, rect, gridLinesX, gridLinesY } from './framework.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const shapePoly = (d) => (d.shape.type === 'circle' ? circlePolygon(d.shape.cx, d.shape.cy, d.shape.r, 40) : d.shape.points);

/**
 * @param {any} spec  CompositionSpec
 * @param {{ poster:{width:number,height:number}, style:any, palette:any, needs:any }} ctx
 * @returns {{ design:number, gameplay:number, total:number, notes:string[], metrics:Record<string,number> }}
 */
export function scoreComposition(spec, ctx) {
  const W = ctx.poster.width, H = ctx.poster.height, md = Math.min(W, H);
  const posterPoly = rectPoly(rect(0, 0, W, H));
  const F = spec.frame || rect(0, 0, W, H);
  const framePoly = rectPoly(F);
  const notes = [];

  // Visual weight centroid (decor area × colour weight, text ink × colour weight).
  let mx = 0, my = 0, mass = 0;
  const figures = [];
  for (const d of spec.decor) {
    const poly = shapePoly(d);
    const inside = multiPolygonArea(clipIntersection(poly, posterPoly));
    if (inside <= 0) continue;
    const wgt = getColour(d.colour).weight ?? 0.5;
    const [cx, cy] = polygonCentroid(poly);
    const m = inside * (d.role === 'field' ? 0.35 : 1) * (0.25 + wgt);
    mx += cx * m; my += cy * m; mass += m;
    if (d.layer !== 'border' && d.role !== 'field') figures.push(poly);
  }
  for (const t of spec.textSlots) {
    const ink = t.box.w * t.box.h * 0.4;
    const m = ink * (0.25 + (t.colourId ? getColour(t.colourId).weight ?? 0.6 : 0.6)) * 1.4;
    mx += (t.box.x + t.box.w / 2) * m; my += (t.box.y + t.box.h / 2) * m; mass += m;
  }
  const cxN = mass ? mx / mass / W - 0.5 : 0, cyN = mass ? my / mass / H - 0.5 : 0;
  const offset = Math.hypot(cxN, cyN);
  // Deliberate asymmetry that still reads as balanced: a mild offset scores best.
  const balance = offset < 0.03 ? 0.85 : offset < 0.2 ? 1 : clamp01(1 - (offset - 0.2) * 3);

  // Negative space vs the style's target.
  const covered = [...figures, ...spec.textSlots.filter((t) => t.layer !== 'border').map((t) => rectPoly(t.box))];
  const coverArea = covered.length ? multiPolygonArea(clipIntersection(clipUnion(covered), framePoly)) : 0;
  const negSpace = 1 - coverArea / (F.w * F.h);
  const negScore = clamp01(1 - 2.2 * Math.abs(negSpace - ctx.style.negativeSpace));

  // Hierarchy: primary dominates secondary by the style's scale ratio; tiers strictly descend.
  const sizes = { primary: 0, secondary: 0, tertiary: 0, fine: 0 };
  for (const t of spec.textSlots) sizes[t.tier] = Math.max(sizes[t.tier], t.size);
  let hierarchy = 1;
  if (sizes.secondary) hierarchy *= clamp01((sizes.primary / sizes.secondary) / (ctx.style.typeScale * 0.8));
  if (sizes.tertiary && sizes.secondary && sizes.tertiary >= sizes.secondary) hierarchy *= 0.6;
  if (sizes.fine && sizes.tertiary && sizes.fine >= sizes.tertiary) hierarchy *= 0.7;
  const presence = clamp01(sizes.primary / (md * 0.14));

  // Legibility: contrast against what is under each block, and minimum sizes.
  let leg = 0;
  for (const t of spec.textSlots) {
    const need = t.size >= md * 0.04 ? 3 : 4.5;
    leg += Math.min(1, (t.contrast ?? 1) / need) * (t.size >= md * 0.013 ? 1 : 0.5);
    // Busy grounds: type crossing several colours reads worse, most of all for primary/secondary text.
    const busy = Math.max(0, (t.underColours ?? 1) - 1);
    if (busy) leg -= Math.min(0.6, busy * (t.tier === 'primary' || t.tier === 'secondary' ? 0.3 : 0.12));
  }
  const legibility = spec.textSlots.length ? leg / spec.textSlots.length : 0;
  if (legibility < 0.95) notes.push(`legibility ${legibility.toFixed(2)}`);

  // Alignment: text edges and decor bounds that land on framework lines.
  const g = spec.framework.grid;
  const tol = md * 0.012;
  const lx = [...gridLinesX(g), W / 2, ...(spec.framework.axes || []).flatMap((a) => (a.x1 === a.x2 ? [a.x1] : []))];
  const ly = [...gridLinesY(g), ...(spec.framework.axes || []).flatMap((a) => (a.y1 === a.y2 ? [a.y1] : []))];
  const near = (v, list) => list.some((l) => Math.abs(l - v) <= tol);
  let aligned = 0, alignTotal = 0;
  for (const t of spec.textSlots) {
    if (Math.abs(t.rotation) > 1e-6) { alignTotal++; aligned += 0.7; continue; }
    alignTotal++;
    const edge = t.align === 'right' ? t.box.x + t.box.w : t.align === 'center' ? t.box.x + t.box.w / 2 : t.box.x;
    if (near(edge, lx) || near(t.box.y, ly) || near(t.box.y + t.box.h, ly)) aligned++;
  }
  for (const d of spec.decor) {
    if (d.role === 'motif') continue;
    alignTotal++;
    if (d.shape.type === 'circle') { if (near(d.shape.cx, lx) || near(d.shape.cy, ly)) aligned++; continue; }
    const xs = d.shape.points.map((p) => p[0]), ys = d.shape.points.map((p) => p[1]);
    if (xs.some((x) => near(x, lx)) || ys.some((y) => near(y, ly)) || xs.some((x) => x <= 0.5 || x >= W - 0.5)) aligned++;
  }
  const alignment = alignTotal ? aligned / alignTotal : 1;

  // Scale contrast across forms and type.
  const dims = spec.decor.map((d) => (d.shape.type === 'circle' ? d.shape.r * 2 : Math.sqrt(Math.max(1, polygonArea(d.shape.points)))))
    .concat(spec.textSlots.map((t) => t.size));
  const scaleRatio = dims.length ? Math.max(...dims) / Math.max(1, Math.min(...dims)) : 1;
  const scaleContrast = clamp01(Math.log(scaleRatio) / Math.log(14));

  // Rhythm: repeated motifs present.
  const motifs = spec.decor.filter((d) => d.role === 'motif').length;
  const rhythm = motifs >= 3 ? 1 : motifs > 0 ? 0.7 : 0.5;

  const design = 0.2 * balance + 0.16 * negScore + 0.18 * hierarchy + 0.18 * legibility + 0.12 * alignment + 0.08 * scaleContrast + 0.04 * rhythm + 0.04 * presence;

  // Gameplay readiness.
  const R = spec.gameplayRegions.route;
  const routeW = clamp01(R.w / ctx.needs.routeMinWidth);
  const routeClear = spec.gameplayRegions.routeClear;
  const parking = spec.gameplayRegions.parking;
  const parkScore = clamp01(parking.length / Math.max(1, ctx.needs.parkingCount + 1));
  const routePoly = rectPoly(R);
  const figInRoute = figures.length ? multiPolygonArea(clipIntersection(clipUnion(figures), routePoly)) / (R.w * R.h) : 0;
  const clutter = clamp01(1 - Math.max(0, figInRoute - 0.45) * 1.5);
  const controls = spec.controls ? clamp01(spec.controls.contrast / 3) : 0;
  const anchors = clamp01(spec.gameplayRegions.anchors.length / 2);
  const gameplay = 0.22 * routeW + 0.22 * routeClear + 0.2 * parkScore + 0.14 * clutter + 0.14 * controls + 0.08 * anchors;
  if (routeClear < 0.9) notes.push(`route clearance ${routeClear}`);

  const total = 0.6 * design + 0.4 * gameplay;
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return {
    design: r3(design), gameplay: r3(gameplay), total: r3(total), notes,
    metrics: {
      balance: r3(balance), centroidOffset: r3(offset), negativeSpace: r3(negSpace), negScore: r3(negScore), hierarchy: r3(hierarchy),
      legibility: r3(legibility), alignment: r3(alignment), scaleContrast: r3(scaleContrast), rhythm: r3(rhythm), presence: r3(presence),
      routeClear: r3(routeClear), parking: parking.length, figInRoute: r3(figInRoute), clutter: r3(clutter),
    },
  };
}
