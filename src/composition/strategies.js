// @ts-check
// Composition strategy library. A structural strategy establishes the framework (grid/axes/angles),
// the route band, text areas and signature artwork; modifiers layer extra decisions on top.
import { makeGrid, colSpan, rowSpan, colsFor, rect, r2, gridLinesX } from './framework.js';
import { addDecor, addField, pickDecorColour, arcPoly, barPoly } from './decor.js';

/**
 * @typedef {import('./framework.js').Rect} Rect
 * @typedef {Object} TextArea
 * @property {string} id
 * @property {'main'|'alt'|'aux'|'fine'} use
 * @property {Rect} rect
 * @property {number} rotation
 * @property {'left'|'center'|'right'} align
 * @property {'top'|'middle'|'bottom'} vAlign
 * @property {string} bg              colour id the text sits on
 * @property {number} [primaryLines]  max lines for primary text in this area
 * @property {number} [scaleBoost]
 */

const DEG = Math.PI / 180;

/** Pick the route column span and the complementary text columns on a modular grid. */
function routeColumns(plan, rng, side, edgeCols = 0) {
  const g = plan.framework?.grid ?? plan.grid0;
  const n = Math.min(g.cols - 1, colsFor(g, plan.needs.routeMinWidth));
  const c0 = side === 'left' ? edgeCols : g.cols - n - edgeCols;
  const span = colSpan(g, c0, n);
  plan.route = rect(span.x - g.gutter / 2, 0, span.w + g.gutter, plan.H);
  let tc0 = side === 'left' ? c0 + n : 0;
  let tn = side === 'left' ? g.cols - tc0 : c0;
  // Keep a one-column breathing gap next to the route when there is room.
  if (tn >= 4) { if (side === 'left') tc0 += 1; tn -= 1; }
  return { c0, n, tc0, tn };
}

/** Record compositionally meaningful x positions for the ball inside the corridor (composer picks y and checks clearance). */
function setBallAndDestination(plan, rng, xCandidates) {
  const R = plan.route;
  const pad = plan.needs.ballR * 1.6;
  const inside = xCandidates.filter((x) => x > R.x + pad && x < R.x + R.w - pad);
  plan.ballXs = (inside.length ? inside : [R.x + R.w / 2]).map((x) => r2(x));
}

/** Standard text stack on a column span: main area anchored top or bottom, aux area at the other end. */
function columnTextAreas(plan, rng, tc0, tn, opts = {}) {
  const g = plan.framework?.grid ?? plan.grid0;
  if (tn <= 0) return;
  const span = colSpan(g, tc0, tn);
  const topAnchor = opts.topAnchor ?? rng.chance(0.5);
  const mainRows = Math.max(2, Math.round(g.rows * rng.pick([0.55, 0.62, 0.7])));
  const auxRows = Math.max(1, g.rows - mainRows - 1);
  const main = rowSpan(g, topAnchor ? 0 : g.rows - mainRows, mainRows);
  const aux = rowSpan(g, topAnchor ? g.rows - auxRows : 0, auxRows);
  const align = opts.align ?? (plan.routeSide === 'left' ? rng.pick(['left', 'left', 'right']) : rng.pick(['left', 'right', 'left']));
  plan.textAreas.push({ id: 'main', use: 'main', rect: rect(span.x, main.y, span.w, main.h), rotation: 0, align, vAlign: topAnchor ? 'top' : 'bottom', bg: opts.bg ?? plan.palette.background });
  plan.textAreas.push({ id: 'aux', use: 'aux', rect: rect(span.x, aux.y, span.w, aux.h), rotation: 0, align, vAlign: topAnchor ? 'bottom' : 'top', bg: opts.bg ?? plan.palette.background });
  plan.controlHints.push({ rect: rect(span.x, topAnchor ? plan.H - g.margin * 0.9 : g.margin * 0.1, span.w, g.margin * 0.8), orientation: 'row', align });
}

function gridIntersections(g, filter) {
  const pts = [];
  for (const x of gridLinesX(g)) for (const y of g.ys) if (!filter || filter(x, y)) pts.push([x, y]);
  return pts;
}

function baseGrid(plan, rng, colsOpts, rowsOpts) {
  const land = plan.W >= plan.H;
  const cols = rng.pick(land ? colsOpts[0] : colsOpts[1]);
  const rows = rng.pick(land ? rowsOpts[0] : rowsOpts[1]);
  const m = plan.margin;
  plan.grid0 = makeGrid(plan.W, plan.H, cols, rows, m, m * rng.pick([0.3, 0.4, 0.5]));
  return plan.grid0;
}

/** @type {Record<string, {kind:'structural'|'modifier', build:(plan:any, rng:import('../core/rng.js').Rng)=>void}>} */
export const STRATEGIES = {
  'asym-grid': {
    kind: 'structural',
    build(plan, rng) {
      const g = baseGrid(plan, rng, [[6, 7, 8, 12], [4, 6]], [[5, 6, 8], [8, 10, 12]]);
      plan.framework = { kind: 'asym-grid', grid: g, axes: [], angle: 0, centre: null };
      plan.routeSide = rng.pick(['left', 'right']);
      const { c0, n, tc0, tn } = routeColumns(plan, rng, plan.routeSide, rng.chance(0.4) ? 1 : 0);
      columnTextAreas(plan, rng, tc0, tn);
      plan.angles = [0, rng.pick([15, 20, 30]) * DEG, -rng.pick([15, 20, 30]) * DEG];
      plan.focusPoints = gridIntersections(g);
      // Signature: a heavy bar along one row line spanning the route columns plus one text column.
      const row = rng.int(1, g.rows - 2);
      const span = colSpan(g, Math.max(0, Math.min(c0, tc0)), Math.min(g.cols, n + 2));
      addDecor(plan, { type: 'polygon', points: barPoly(span.x + span.w / 2, g.ys[row], span.w, g.gutter * rng.pick([1, 2, 3]), 0) }, pickDecorColour(plan, rng), 2, 'figure');
      plan.anchors.push(...gridIntersections(g, (x) => x > plan.route.x && x < plan.route.x + plan.route.w).slice(0, 8).map(([x, y]) => ({ x, y, size: g.colW, angle: 0, designRole: 'motif' })));
      setBallAndDestination(plan, rng, gridLinesX(g));
    },
  },

  'central-axis': {
    kind: 'structural',
    build(plan, rng) {
      const g = baseGrid(plan, rng, [[6, 8, 12], [4, 6]], [[6, 8], [8, 12]]);
      const ax = plan.W / 2;
      plan.framework = { kind: 'central-axis', grid: g, axes: [{ x1: ax, y1: 0, x2: ax, y2: plan.H }], angle: 0, centre: [ax, plan.H * rng.pick([0.38, 0.45, 0.55])] };
      const rw = Math.max(plan.needs.routeMinWidth, plan.W * 0.3);
      plan.route = rect(ax - rw / 2, 0, rw, plan.H);
      plan.routeSide = 'centre';
      const flankW = (plan.W - rw) / 2 - plan.margin - g.gutter;
      const vertical = flankW < plan.W * 0.24;
      const ys = rowSpan(g, 0, g.rows);
      const leftR = rect(plan.margin, ys.y, flankW, ys.h);
      const rightR = rect(plan.W - plan.margin - flankW, ys.y, flankW, ys.h);
      const vA = rng.pick(['top', 'bottom', 'middle']);
      if (vertical) {
        // Narrow flanks: read upward on the left, downward on the right (mirror symmetry about the axis).
        plan.textAreas.push({ id: 'main', use: 'main', rect: leftR, rotation: -Math.PI / 2, align: 'center', vAlign: 'bottom', bg: plan.palette.background, primaryLines: 1 });
        plan.textAreas.push({ id: 'alt', use: 'alt', rect: rightR, rotation: Math.PI / 2, align: 'center', vAlign: 'bottom', bg: plan.palette.background, primaryLines: 1 });
      } else {
        const h = ys.h * 0.62;
        const y = vA === 'top' ? ys.y : vA === 'bottom' ? ys.y + ys.h - h : ys.y + (ys.h - h) / 2;
        plan.textAreas.push({ id: 'main', use: 'main', rect: rect(leftR.x, y, leftR.w, h), rotation: 0, align: 'right', vAlign: vA, bg: plan.palette.background });
        plan.textAreas.push({ id: 'alt', use: 'alt', rect: rect(rightR.x, y, rightR.w, h), rotation: 0, align: 'left', vAlign: vA, bg: plan.palette.background });
        const ay = vA === 'bottom' ? ys.y : ys.y + ys.h - ys.h * 0.28;
        plan.textAreas.push({ id: 'aux', use: 'aux', rect: rect(rightR.x, ay, rightR.w, ys.h * 0.28), rotation: 0, align: 'left', vAlign: vA === 'bottom' ? 'top' : 'bottom', bg: plan.palette.background });
      }
      // Signature: concentric/stacked forms centred on the axis.
      const [cx, cy] = plan.framework.centre;
      const R = Math.min(rw * 0.75, plan.H * 0.32);
      const c1 = pickDecorColour(plan, rng);
      addDecor(plan, { type: 'circle', cx: r2(cx), cy: r2(cy), r: r2(R) }, c1, 2, 'figure');
      if (rng.chance(0.6)) addDecor(plan, { type: 'polygon', points: barPoly(cx, cy + R * rng.pick([0.6, 1.0, 1.3]), R * 2.4, R * 0.18, 0) }, pickDecorColour(plan, rng, [c1]), 3, 'figure');
      plan.angles = [0, rng.pick([20, 30, 45]) * DEG, -rng.pick([20, 30, 45]) * DEG];
      plan.focusPoints = [[cx, cy], [cx, plan.H * 0.2], [cx, plan.H * 0.8]];
      plan.anchors.push({ x: cx, y: cy, size: R, angle: 0, designRole: 'focal' }, { x: cx, y: plan.H * 0.75, size: R * 0.5, angle: 0, designRole: 'counterweight' });
      plan.controlHints.push({ rect: rect(ax - rw / 2, plan.H - plan.margin * 0.9, rw, plan.margin * 0.8), orientation: 'row', align: 'center' });
      setBallAndDestination(plan, rng, [ax, ax - g.colW / 2, ax + g.colW / 2]);
    },
  },

  diagonal: {
    kind: 'structural',
    build(plan, rng) {
      const g = baseGrid(plan, rng, [[6, 8], [4, 6]], [[6, 8], [8, 10]]);
      const theta = rng.pick([18, 22, 26, 30, 34]) * DEG;
      plan.routeSide = rng.pick(['left', 'right']);
      const { tc0, tn } = routeColumns(plan, rng, plan.routeSide, 0);
      // Rising diagonal text in the text half; the angle is shared by bars and later by beams.
      const rot = plan.routeSide === 'left' ? -theta : theta;
      plan.framework = { kind: 'diagonal', grid: g, axes: [{ x1: 0, y1: plan.H, x2: plan.W, y2: plan.H - Math.tan(theta) * plan.W }], angle: rot, centre: null };
      const span = colSpan(g, tc0, tn);
      const ys = rowSpan(g, 0, g.rows);
      const mainH = ys.h * 0.66;
      const topAnchor = rng.chance(0.5);
      plan.textAreas.push({ id: 'main', use: 'main', rect: rect(span.x, topAnchor ? ys.y : ys.y + ys.h - mainH, span.w, mainH), rotation: rot, align: 'left', vAlign: 'middle', bg: plan.palette.background });
      plan.textAreas.push({ id: 'aux', use: 'aux', rect: rect(span.x, topAnchor ? ys.y + mainH + g.gutter : ys.y, span.w, ys.h - mainH - g.gutter), rotation: 0, align: 'left', vAlign: topAnchor ? 'bottom' : 'top', bg: plan.palette.background });
      // Signature: one long bar across the poster at the framework angle, plus thinner parallels.
      const c = pickDecorColour(plan, rng);
      const L = Math.hypot(plan.W, plan.H) * 1.2;
      const t = Math.min(plan.W, plan.H) * rng.pick([0.05, 0.08, 0.11]);
      const cy = plan.H * rng.pick([0.4, 0.55, 0.7]);
      addDecor(plan, { type: 'polygon', points: barPoly(plan.W / 2, cy, L, t, rot) }, c, 2, 'figure');
      for (let i = 1; i <= rng.int(1, 3); i++) addDecor(plan, { type: 'polygon', points: barPoly(plan.W / 2 - Math.sin(rot) * t * 2.2 * i, cy + Math.cos(rot) * t * 2.2 * i, L, t * 0.25, rot) }, c, 2, 'motif');
      plan.angles = [rot, -rot, rot / 2];
      plan.focusPoints = gridIntersections(g).filter((_, i) => i % 3 === 0);
      plan.anchors.push(...[0.25, 0.5, 0.75].map((f) => ({ x: plan.route.x + plan.route.w / 2, y: plan.H * f, size: g.colW, angle: rot, designRole: 'directional' })));
      columnControls(plan, span, topAnchor);
      setBallAndDestination(plan, rng, gridLinesX(g));
    },
  },

  radial: {
    kind: 'structural',
    build(plan, rng) {
      const g = baseGrid(plan, rng, [[6, 8], [4, 6]], [[6, 8], [8, 12]]);
      plan.routeSide = rng.pick(['left', 'right']);
      plan.framework = { kind: 'radial', grid: g, axes: [], angle: 0, centre: null };
      const { tc0, tn } = routeColumns(plan, rng, plan.routeSide, rng.chance(0.5) ? 1 : 0);
      const cx = plan.route.x + plan.route.w * rng.pick([0.35, 0.5, 0.65]);
      const cy = plan.H * rng.pick([0.25, 0.35, 0.45]);
      plan.framework.centre = [r2(cx), r2(cy)];
      const n = rng.pick([8, 12, 16]);
      const R = Math.hypot(plan.W, plan.H);
      const c = pickDecorColour(plan, rng);
      const step = (Math.PI * 2) / n;
      const a0 = rng.float(0, step);
      for (let i = 0; i < n; i += 2) {
        const a = a0 + i * step;
        addDecor(plan, { type: 'polygon', points: [[r2(cx), r2(cy)], [r2(cx + R * Math.cos(a)), r2(cy + R * Math.sin(a))], [r2(cx + R * Math.cos(a + step)), r2(cy + R * Math.sin(a + step))]] }, c, 1, 'motif');
      }
      addDecor(plan, { type: 'circle', cx: r2(cx), cy: r2(cy), r: r2(Math.min(plan.W, plan.H) * rng.pick([0.08, 0.12, 0.16])) }, pickDecorColour(plan, rng, [c]), 3, 'figure');
      // Text sits on the nearest ray angle within ±30° so typography follows the burst.
      const rays = Array.from({ length: n }, (_, i) => a0 + i * step).map((a) => Math.atan2(Math.sin(a), Math.cos(a)));
      const flat = rays.map((a) => (Math.abs(a) > Math.PI / 2 ? a - Math.sign(a) * Math.PI : a)).filter((a) => Math.abs(a) <= 30 * DEG && Math.abs(a) > 4 * DEG);
      const rot = flat.length && rng.chance(0.55) ? rng.pick(flat) : 0;
      const span = colSpan(g, tc0, tn);
      const ys = rowSpan(g, 0, g.rows);
      const top = cy > plan.H * 0.4;
      plan.textAreas.push({ id: 'main', use: 'main', rect: rect(span.x, top ? ys.y : ys.y + ys.h * 0.38, span.w, ys.h * 0.62), rotation: rot, align: plan.routeSide === 'left' ? 'right' : 'left', vAlign: top ? 'top' : 'bottom', bg: plan.palette.background });
      plan.textAreas.push({ id: 'aux', use: 'aux', rect: rect(span.x, top ? ys.y + ys.h * 0.72 : ys.y, span.w, ys.h * 0.28), rotation: 0, align: plan.routeSide === 'left' ? 'right' : 'left', vAlign: top ? 'bottom' : 'top', bg: plan.palette.background });
      plan.angles = [0, ...rays.filter((a) => Math.abs(a) < 50 * DEG && Math.abs(a) > 8 * DEG).slice(0, 3)];
      if (plan.angles.length < 2) plan.angles.push(30 * DEG);
      plan.focusPoints = [[cx, cy], ...gridIntersections(g).filter((_, i) => i % 4 === 0)];
      plan.anchors.push({ x: cx, y: cy, size: R * 0.05, angle: 0, designRole: 'focal' });
      columnControls(plan, span, !top);
      setBallAndDestination(plan, rng, [cx]);
    },
  },

  'split-field': {
    kind: 'structural',
    build(plan, rng) {
      const g = baseGrid(plan, rng, [[6, 8, 10], [4, 6]], [[6, 8], [8, 10]]);
      plan.framework = { kind: 'split-field', grid: g, axes: [], angle: 0, centre: null };
      plan.routeSide = rng.pick(['left', 'right']);
      const { tc0, tn } = routeColumns(plan, rng, plan.routeSide, 0);
      // Split line falls on the gutter between route and text columns: two flat colour fields.
      const splitX = plan.routeSide === 'left' ? plan.route.x + plan.route.w : plan.route.x;
      const fieldColour = pickDecorColour(plan, rng);
      const textOnField = rng.chance(0.5);
      const fieldRect = textOnField === (plan.routeSide === 'left') ? rect(splitX, 0, plan.W - splitX, plan.H) : rect(0, 0, splitX, plan.H);
      addField(plan, fieldRect, fieldColour, 0);
      plan.framework.axes.push({ x1: splitX, y1: 0, x2: splitX, y2: plan.H });
      columnTextAreas(plan, rng, tc0, tn, { bg: textOnField ? fieldColour : plan.palette.background });
      plan.angles = [0, rng.pick([15, 25, 35]) * DEG, -rng.pick([15, 25, 35]) * DEG];
      plan.focusPoints = [[splitX, plan.H * 0.3], [splitX, plan.H * 0.62], ...gridIntersections(g).filter((_, i) => i % 5 === 0)];
      plan.anchors.push({ x: splitX, y: plan.H * 0.5, size: g.colW, angle: 0, designRole: 'connector' });
      setBallAndDestination(plan, rng, gridLinesX(g));
    },
  },

  bands: {
    kind: 'structural',
    build(plan, rng) {
      const g = baseGrid(plan, rng, [[6, 8, 12], [4, 6]], [[6, 8, 12], [10, 12]]);
      plan.framework = { kind: 'bands', grid: g, axes: [], angle: 0, centre: null };
      plan.routeSide = rng.pick(['left', 'right']);
      const { tc0, tn } = routeColumns(plan, rng, plan.routeSide, rng.chance(0.3) ? 1 : 0);
      // Band heights follow a stepped ratio (rhythm), snapped to row lines.
      const seq = rng.pick([[1, 1, 2, 3, 5], [3, 1, 2, 1, 1], [1, 2, 1, 3], [2, 1, 1, 2, 3, 1]]);
      const total = seq.reduce((a, b) => a + b, 0);
      const cA = pickDecorColour(plan, rng);
      const cB = rng.chance(0.5) ? plan.palette.background : pickDecorColour(plan, rng, [cA]);
      // In-frame bands are solid unless passable, so they run from the wall up to the corridor edge;
      // with a target colour available they may continue through the corridor as a passable segment.
      const R = plan.route;
      const sideRect = (yy, hh) => (plan.routeSide === 'left' ? rect(R.x + R.w, yy, plan.W - R.x - R.w, hh) : rect(0, yy, R.x, hh));
      const throughCorridor = plan.targetId && rng.chance(0.5);
      let y = 0, tallest = null;
      seq.forEach((s, i) => {
        const h = (plan.H * s) / total;
        const c = i % 2 ? cB : cA;
        if (c !== plan.palette.background) {
          addField(plan, sideRect(y, h), c, 0.5);
          if (throughCorridor && i % 2 === 0) addField(plan, rect(R.x, y, R.w, h), plan.targetId, 0.5);
        }
        if (!tallest || h > tallest.h) tallest = { y, h, c };
        y += h;
      });
      const span = colSpan(g, tc0, tn);
      const inset = plan.margin * 0.5;
      plan.textAreas.push({ id: 'main', use: 'main', rect: rect(span.x, tallest.y + inset, span.w, tallest.h - 2 * inset), rotation: 0, align: 'left', vAlign: rng.pick(['top', 'bottom', 'middle']), bg: tallest.c });
      const auxTop = tallest.y > plan.H / 2;
      plan.textAreas.push({ id: 'aux', use: 'aux', rect: rect(span.x, auxTop ? plan.margin : plan.H - plan.margin - plan.H * 0.18, span.w, plan.H * 0.18), rotation: 0, align: 'left', vAlign: auxTop ? 'top' : 'bottom', bg: plan.palette.background, mixedBg: true });
      plan.angles = [0, rng.pick([10, 15, 20]) * DEG, -rng.pick([10, 15, 20]) * DEG];
      plan.focusPoints = gridIntersections(g).filter((_, i) => i % 3 === 1);
      plan.anchors.push(...[0.2, 0.45, 0.7].map((f) => ({ x: plan.route.x + plan.route.w / 2, y: plan.H * f, size: g.colW, angle: 0, designRole: 'motif' })));
      plan.controlHints.push({ rect: rect(span.x, auxTop ? plan.H - plan.margin * 0.9 : plan.margin * 0.1, span.w, plan.margin * 0.8), orientation: 'row', align: 'left' });
      setBallAndDestination(plan, rng, gridLinesX(g));
    },
  },

  'overlap-regions': {
    kind: 'structural',
    build(plan, rng) {
      const g = baseGrid(plan, rng, [[6, 8], [4, 6]], [[6, 8], [8, 10]]);
      plan.framework = { kind: 'overlap-regions', grid: g, axes: [], angle: 0, centre: null };
      plan.routeSide = rng.pick(['left', 'right']);
      const { tc0, tn } = routeColumns(plan, rng, plan.routeSide, 0);
      // Two or three big flat forms whose overlap is a third flat colour: the poster previews "mixing".
      const R = plan.route;
      const md = Math.min(plan.W, plan.H);
      const cA = pickDecorColour(plan, rng);
      const cB = pickDecorColour(plan, rng, [cA]);
      const cO = pickDecorColour(plan, rng, [cA, cB]);
      const discs = rng.chance(0.5);
      const cx = R.x + R.w / 2, cy = plan.H * rng.pick([0.42, 0.5, 0.58]);
      const off = md * rng.pick([0.1, 0.14]);
      if (discs) {
        const r = md * rng.pick([0.22, 0.28, 0.33]);
        addDecor(plan, { type: 'circle', cx: r2(cx - off), cy: r2(cy - off * 0.4), r: r2(r) }, cA, 1, 'figure');
        addDecor(plan, { type: 'circle', cx: r2(cx + off), cy: r2(cy + off * 0.4), r: r2(r) }, cB, 1.1, 'figure');
        plan.overlapPairs.push({ a: plan.decor.length - 2, b: plan.decor.length - 1, colour: cO });
      } else {
        const w = R.w * 0.8, h = plan.H * 0.38;
        addField(plan, rect(cx - w / 2 - off, cy - h / 2 - off, w, h), cA, 1);
        addField(plan, rect(cx - w / 2 + off, cy - h / 2 + off, w, h), cB, 1.1);
        plan.overlapPairs.push({ a: plan.decor.length - 2, b: plan.decor.length - 1, colour: cO });
      }
      columnTextAreas(plan, rng, tc0, tn);
      plan.angles = [0, rng.pick([20, 30, 40]) * DEG, -rng.pick([20, 30, 40]) * DEG];
      plan.focusPoints = [[cx, cy], ...gridIntersections(g).filter((_, i) => i % 4 === 0)];
      plan.anchors.push({ x: cx, y: cy, size: off * 2, angle: 0, designRole: 'focal' });
      setBallAndDestination(plan, rng, [cx - off, cx, cx + off]);
    },
  },

  'circle-bar': {
    kind: 'structural',
    build(plan, rng) {
      const g = baseGrid(plan, rng, [[6, 8], [4, 6]], [[6, 8], [8, 10]]);
      plan.routeSide = rng.pick(['left', 'right']);
      const { tc0, tn } = routeColumns(plan, rng, plan.routeSide, 0);
      const md = Math.min(plan.W, plan.H);
      const R = plan.route;
      const cx = R.x + R.w / 2, cy = plan.H * rng.pick([0.36, 0.45, 0.55]);
      const r = Math.min(md * rng.pick([0.26, 0.32, 0.38]), R.w * 0.62);
      plan.framework = { kind: 'circle-bar', grid: g, axes: [{ x1: 0, y1: cy, x2: plan.W, y2: cy }], angle: 0, centre: [r2(cx), r2(cy)] };
      const cDisc = pickDecorColour(plan, rng);
      const cBar = pickDecorColour(plan, rng, [cDisc]);
      addDecor(plan, { type: 'circle', cx: r2(cx), cy: r2(cy), r: r2(r) }, cDisc, 1, 'figure');
      // The bar carries the primary type (Bass-style title strip) from the disc out to the poster edge.
      const span = colSpan(g, tc0, tn);
      const barH = md * rng.pick([0.16, 0.2, 0.24]);
      const barY = cy + rng.pick([-0.5, 0.15, 0.6]) * r;
      const x0 = plan.routeSide === 'left' ? cx : 0;
      const x1 = plan.routeSide === 'left' ? plan.W : cx;
      addField(plan, rect(x0, barY - barH / 2, x1 - x0, barH), cBar, 2);
      plan.textAreas.push({ id: 'main', use: 'main', rect: rect(span.x, barY - barH / 2 + barH * 0.12, span.w, barH * 0.76), rotation: 0, align: plan.routeSide === 'left' ? 'right' : 'left', vAlign: 'middle', bg: cBar, primaryLines: 1 });
      const above = barY - barH / 2 - plan.margin, below = plan.H - plan.margin - (barY + barH / 2);
      const auxTop = above > below;
      plan.textAreas.push({ id: 'aux', use: 'aux', rect: rect(span.x, auxTop ? plan.margin : barY + barH / 2 + g.gutter, span.w, (auxTop ? above : below) - g.gutter), rotation: 0, align: plan.routeSide === 'left' ? 'right' : 'left', vAlign: auxTop ? 'top' : 'bottom', bg: plan.palette.background });
      plan.angles = [0, rng.pick([15, 25]) * DEG, -rng.pick([15, 25]) * DEG];
      plan.focusPoints = [[cx, cy], [cx, cy - r], [cx, cy + r], ...gridIntersections(g).filter((_, i) => i % 5 === 0)];
      plan.anchors.push({ x: cx, y: cy, size: r, angle: 0, designRole: 'focal' }, { x: cx, y: barY, size: barH, angle: 0, designRole: 'connector' });
      columnControls(plan, span, !auxTop);
      setBallAndDestination(plan, rng, [cx, cx - r * 0.5, cx + r * 0.5]);
    },
  },

  wedge: {
    kind: 'structural',
    build(plan, rng) {
      const g = baseGrid(plan, rng, [[6, 8], [4, 6]], [[6, 8], [8, 10]]);
      plan.routeSide = rng.pick(['left', 'right']);
      const { tc0, tn } = routeColumns(plan, rng, plan.routeSide, 0);
      const theta = rng.pick([20, 28, 36]) * DEG;
      const R = plan.route;
      const md = Math.min(plan.W, plan.H);
      const tipX = R.x + R.w * rng.pick([0.4, 0.55]), tipY = plan.H * rng.pick([0.4, 0.5, 0.6]);
      const dirSign = plan.routeSide === 'left' ? -1 : 1;
      const ang = plan.routeSide === 'left' ? Math.PI - theta : theta;
      plan.framework = { kind: 'wedge', grid: g, axes: [], angle: dirSign * theta, centre: [r2(tipX), r2(tipY)] };
      // Field disc in the route, pierced by a wedge coming from the text side.
      const cField = pickDecorColour(plan, rng);
      addDecor(plan, { type: 'circle', cx: r2(tipX), cy: r2(tipY), r: r2(md * rng.pick([0.2, 0.26])) }, cField, 1, 'figure');
      const L = plan.W * 0.75;
      const dir = [Math.cos(ang + Math.PI), Math.sin(ang + Math.PI)];
      const tail = [tipX - dir[0] * L, tipY - dir[1] * L];
      const nrm = [-dir[1], dir[0]];
      const base = md * rng.pick([0.07, 0.1]);
      addDecor(plan, { type: 'polygon', points: [[r2(tipX + dir[0] * md * 0.08), r2(tipY + dir[1] * md * 0.08)], [r2(tail[0] + nrm[0] * base), r2(tail[1] + nrm[1] * base)], [r2(tail[0] - nrm[0] * base), r2(tail[1] - nrm[1] * base)]] }, pickDecorColour(plan, rng, [cField]), 2, 'figure');
      const span = colSpan(g, tc0, tn);
      const ys = rowSpan(g, 0, g.rows);
      const top = tipY > plan.H * 0.5;
      const rot = dirSign * -theta * 0.999;
      plan.textAreas.push({ id: 'main', use: 'main', rect: rect(span.x, top ? ys.y : ys.y + ys.h * 0.42, span.w, ys.h * 0.58), rotation: rot, align: 'left', vAlign: 'middle', bg: plan.palette.background });
      plan.textAreas.push({ id: 'aux', use: 'aux', rect: rect(span.x, top ? ys.y + ys.h * 0.66 : ys.y, span.w, ys.h * 0.3), rotation: 0, align: 'left', vAlign: top ? 'bottom' : 'top', bg: plan.palette.background });
      plan.angles = [rot, -rot, 0];
      plan.focusPoints = [[tipX, tipY], ...gridIntersections(g).filter((_, i) => i % 4 === 0)];
      plan.anchors.push({ x: tipX, y: tipY, size: md * 0.1, angle: rot, designRole: 'directional' });
      columnControls(plan, span, !top);
      setBallAndDestination(plan, rng, [tipX]);
    },
  },

  // ---- modifiers ----

  'big-numeral': {
    kind: 'modifier',
    build(plan, rng) {
      // Primary type set at monumental scale, one line; tall areas turn it vertical.
      plan.bigPrimary = true;
      const main = plan.textAreas.find((a) => a.use === 'main');
      if (!main) return;
      main.primaryLines = 1;
      main.scaleBoost = rng.pick([1.25, 1.4, 1.6]);
      if (main.rotation === 0 && main.rect.h > main.rect.w * 1.25 && rng.chance(0.6)) main.rotation = rng.pick([-Math.PI / 2, Math.PI / 2]);
    },
  },

  'vertical-column': {
    kind: 'modifier',
    build(plan, rng) {
      // A narrow vertical text column, either between route and poster edge or against the route band.
      const R = plan.route;
      const g = plan.framework?.grid ?? plan.grid0;
      const leftGap = R.x - plan.margin * 0.5, rightGap = plan.W - (R.x + R.w) - plan.margin * 0.5;
      const minW = Math.min(plan.W, plan.H) * 0.05;
      const colW = Math.max(minW, Math.min(g.colW * 0.6, plan.W * 0.06));
      const side = plan.routeSide === 'left' ? (leftGap >= colW ? 'outer-left' : 'inner-right') : (rightGap >= colW ? 'outer-right' : 'inner-left');
      let x;
      if (side === 'outer-left') x = plan.margin * 0.5;
      else if (side === 'outer-right') x = plan.W - plan.margin * 0.5 - colW;
      else if (side === 'inner-right') x = R.x + R.w + g.gutter * 0.25;
      else x = R.x - g.gutter * 0.25 - colW;
      const r = rect(x, plan.margin, colW, plan.H - 2 * plan.margin);
      for (const a of plan.textAreas) {
        if (a.use === 'aux' && a.rect.x < r.x + r.w && r.x < a.rect.x + a.rect.w) {
          // Shrink overlapping aux horizontally to make room for the column.
          if (a.rect.x < r.x) a.rect = rect(a.rect.x, a.rect.y, r.x - a.rect.x - g.gutter * 0.3, a.rect.h);
          else a.rect = rect(r.x + r.w + g.gutter * 0.3, a.rect.y, a.rect.x + a.rect.w - (r.x + r.w + g.gutter * 0.3), a.rect.h);
        }
      }
      for (const a of plan.textAreas) {
        if (a.use === 'main' && a.rect.x < r.x + r.w && r.x < a.rect.x + a.rect.w) {
          if (a.rect.x < r.x) a.rect = rect(a.rect.x, a.rect.y, r.x - a.rect.x - g.gutter * 0.3, a.rect.h);
          else a.rect = rect(r.x + r.w + g.gutter * 0.3, a.rect.y, a.rect.x + a.rect.w - (r.x + r.w + g.gutter * 0.3), a.rect.h);
        }
      }
      plan.textAreas.push({ id: 'column', use: 'aux', rect: r, rotation: rng.pick([-Math.PI / 2, Math.PI / 2]), align: 'left', vAlign: 'middle', bg: plan.palette.background, column: true });
      if (rng.chance(0.5)) addDecor(plan, { type: 'polygon', points: [[r2(x + colW + 2), r2(plan.margin)], [r2(x + colW + 5), r2(plan.margin)], [r2(x + colW + 5), r2(plan.H - plan.margin)], [r2(x + colW + 2), r2(plan.H - plan.margin)]] }, plan.palette.ink, 4, 'rule');
    },
  },

  'corner-anchor': {
    kind: 'modifier',
    build(plan, rng) {
      // A heavy corner form that also houses the controls.
      const md = Math.min(plan.W, plan.H);
      const textCorners = plan.textAreas.filter((a) => a.use === 'main').map((a) => [a.rect.x + a.rect.w / 2 < plan.W / 2 ? 0 : plan.W, a.rect.y + a.rect.h / 2 < plan.H / 2 ? 0 : plan.H]);
      const corners = [[0, plan.H], [plan.W, plan.H], [0, 0], [plan.W, 0]].filter(([x, y]) => !textCorners.some((c) => c[0] === x && c[1] === y) && !plan.claimedCorners.some((c) => c[0] === x && c[1] === y));
      if (!corners.length) return;
      const [x, y] = rng.pick(corners);
      const r = md * rng.pick([0.2, 0.26, 0.32]);
      const a0 = x === 0 && y === 0 ? 0 : x !== 0 && y === 0 ? Math.PI / 2 : x !== 0 ? Math.PI : -Math.PI / 2;
      const c = pickDecorColour(plan, rng);
      if (rng.chance(0.6)) addDecor(plan, { type: 'polygon', points: arcPoly(x, y, r, a0, a0 + Math.PI / 2) }, c, 1.5, 'figure');
      else addField(plan, rect(x === 0 ? 0 : x - r, y === 0 ? 0 : y - r, r, r), c, 1.5);
      plan.claimedCorners.push([x, y]);
      const s = plan.needs.iconSize;
      const nCtl = plan.needs.controlCount ?? 4;
      const cw = nCtl * s + (nCtl - 1) * s * 0.3;
      const vertical = rng.chance(0.4);
      const w = vertical ? s : cw, h = vertical ? cw : s;
      const pad = md * 0.03;
      plan.controlHints.unshift({ rect: rect(x === 0 ? pad : plan.W - pad - w, y === 0 ? pad : plan.H - pad - h, w, h), orientation: vertical ? 'column' : 'row', align: 'left', onColour: c, exact: true });
    },
  },

  rhythm: {
    kind: 'modifier',
    build(plan, rng) {
      // Evenly spaced repeated motif on a framework line; also offers motif slots for gameplay pieces.
      const g = plan.framework?.grid ?? plan.grid0;
      const horiz = rng.chance(0.6);
      const n = rng.int(5, 11);
      const md = Math.min(plan.W, plan.H);
      const size = md * rng.pick([0.018, 0.026, 0.034]);
      const motif = rng.pick(['dot', 'bar', 'tri']);
      const c = pickDecorColour(plan, rng);
      const line = horiz ? rng.pick(g.ys.slice(1)) : rng.pick(gridLinesX(g));
      const span = horiz ? plan.W - 2 * plan.margin : plan.H - 2 * plan.margin;
      const step = span / (n - 1);
      for (let i = 0; i < n; i++) {
        const px = horiz ? plan.margin + i * step : line;
        const py = horiz ? line : plan.margin + i * step;
        if (motif === 'dot') addDecor(plan, { type: 'circle', cx: r2(px), cy: r2(py), r: r2(size) }, c, 3.5, 'motif');
        else if (motif === 'bar') addDecor(plan, { type: 'polygon', points: barPoly(px, py, size * (horiz ? 0.8 : 4), size * (horiz ? 4 : 0.8), 0) }, c, 3.5, 'motif');
        else addDecor(plan, { type: 'polygon', points: [[r2(px - size), r2(py + size)], [r2(px + size), r2(py + size)], [r2(px), r2(py - size)]] }, c, 3.5, 'motif');
      }
      plan.rhythm = { horiz, line, step, n };
    },
  },
};

/** Controls along the text column, at the end opposite the main text. */
function columnControls(plan, span, atBottom) {
  plan.controlHints.push({ rect: rect(span.x, atBottom ? plan.H - plan.margin * 0.9 : plan.margin * 0.1, span.w, plan.margin * 0.8), orientation: 'row', align: 'left' });
}

export const STRUCTURAL_IDS = Object.keys(STRATEGIES).filter((k) => STRATEGIES[k].kind === 'structural');
export const MODIFIER_IDS = Object.keys(STRATEGIES).filter((k) => STRATEGIES[k].kind === 'modifier');
