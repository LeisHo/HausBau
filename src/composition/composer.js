// @ts-check
// Composition engine: border → frame framework → roles → typography → artwork → ball start → zones, as scored candidates.
import { STRATEGIES, STRUCTURAL_IDS } from './strategies.js';
import { DECOR, addDecor } from './decor.js';
import { fitText } from './typeset.js';
import { textZoneFor, Occupancy } from './zones.js';
import { scoreComposition } from './scoring.js';
import { chooseBorder, borderTextAreas } from './border.js';
import { rect, r2, rotatedBox, maxRotatedBox, rectPoly, polyBounds } from './framework.js';
import { getColour } from '../colour/colourIndex.js';
import { contrastRatio, hexToRgb } from '../colour/colourMath.js';
import { pickControlColour, dimmedContrast, ICON_MIN_CONTRAST, PREFERRED_CONTRAST } from '../colour/controlColour.js';
import { overlapArea, circlePolygon, clipIntersection, clipDifference, pointInPolygon, pointPolygonDistance, polygonArea } from '../core/geometry.js';

/**
 * @typedef {import('./framework.js').Rect} Rect
 * @typedef {Object} TextRequest
 * @property {string} lang
 * @property {string} fontId
 * @property {{text:string}} colour            colour name or code
 * @property {{text:string}} level             formatted level number
 * @property {{text:string, role?:string}} [secondary]  headline/title (always used as secondary when both colour and level are primary)
 * @property {{text:string, role?:string}} [tertiary]   instruction / cue
 * @property {{text:string}} [fine]
 * @property {{text:string, role?:string}[]} [meta]      editorial details: dates, edition numbers, captions, credits
 * @property {'colour'|'level'|'both'} [primary]       forced primary choice (otherwise ≈50/50, sometimes both)
 *
 * @typedef {Object} GameplayNeeds
 * @property {number} ballR
 * @property {number} routeMinWidth   corridor width kept clear of heavy fixed geometry
 * @property {number} parkingCount
 * @property {number} parkingMin
 * @property {number} iconSize
 * @property {boolean} swatch
 * @property {number} objectDensity   0..1 expected gameplay clutter; tightens text tolerances
 */

const TIER_ORDER = ['primary', 'secondary', 'tertiary', 'fine'];

/** Default generic gameplay needs scaled to the poster. */
export function defaultNeeds(poster, over = {}) {
  const md = Math.min(poster.width, poster.height);
  const ballR = r2(poster.width * 0.028 * (poster.width >= poster.height ? 1 : 1.4));
  return {
    ballR,
    routeMinWidth: r2(Math.max(poster.width * 0.28, ballR * 8)),
    parkingCount: 2,
    parkingMin: r2(md * 0.15),
    iconSize: r2(Math.max(md * 0.1, 64)),
    controlCount: 4,
    swatch: true,
    objectDensity: 0.4,
    ...over,
  };
}

/** Passable colour ids: background and (if the palette names one) the target colour. */
export function passableIds(palette) {
  const roles = palette.roles || {};
  const target = palette.target ?? Object.keys(roles).find((k) => roles[k] === 'target') ?? null;
  return { background: palette.background, target };
}

/**
 * Compose a poster: build several genuinely different candidates, score them and pick with controlled variation.
 * @param {import('../core/rng.js').Rng} rng
 * @param {{ poster:{width:number,height:number}, style:any, palette:any, texts:TextRequest, gameplay?:Partial<GameplayNeeds>,
 *           history?:{strategies?:string[][], borders?:string[]}, candidates?:number, accept?:(spec:any)=>boolean }} input
 */
export function compose(rng, input) {
  const list = composeCandidates(rng, input);
  if (!list.length) return null;
  const sel = selectCandidate(rng.fork('select'), list, input.history);
  if (sel?.fineTrim) input.texts.fine = sel.fineTrim;
  return sel;
}

/** All scored, valid candidates. */
export function composeCandidates(rng, input) {
  const n = input.candidates ?? 7;
  const style = input.style;
  const recent = (input.history?.strategies ?? []).slice(0, 3).map((s) => s[0]);
  const pool = style.structural.filter((s) => STRUCTURAL_IDS.includes(s));
  const order = [];
  // Distinct structural strategies first (weighted against recent posters), then repeats with fresh randomness.
  let remaining = pool.slice();
  for (let i = 0; i < n; i++) {
    if (!remaining.length) remaining = pool.slice();
    const pick = rng.weighted(remaining, (s) => (recent[0] === s ? 0.15 : recent.includes(s) ? 0.5 : 1));
    order.push(pick);
    remaining = remaining.filter((s) => s !== pick);
  }
  const out = [];
  order.forEach((structural, i) => {
    const spec = buildCandidate(rng.fork(`cand${i}`), input, structural);
    if (!spec) return;
    if (input.accept && !input.accept(spec)) return;
    out.push(spec);
  });
  return out;
}

/**
 * Softmax over the top candidates plus a recency penalty: good designs win most of the time, not always.
 * @param {import('../core/rng.js').Rng} rng @param {any[]} list @param {{strategies?:string[][], borders?:string[]}} [history]
 */
export function selectCandidate(rng, list, history) {
  const recent = history?.strategies ?? [];
  const recentBorders = history?.borders ?? [];
  const adj = list.map((c) => {
    let pen = 0;
    recent.slice(0, 4).forEach((ids, k) => {
      const shared = c.strategyIds.filter((s) => ids.includes(s)).length;
      pen += shared * [0.08, 0.05, 0.03, 0.02][k] * (c.strategyIds[0] === ids[0] ? 1.5 : 1);
    });
    if (recentBorders[0] === c.border.kind) pen += 0.04;
    return { c, v: c.scores.total - pen };
  }).sort((a, b) => b.v - a.v);
  const top = adj.slice(0, 4);
  const T = 0.04;
  const m = top[0].v;
  const pick = rng.weighted(top, (t) => Math.exp((t.v - m) / T));
  pick.c.scores.candidates = list.length;
  return pick.c;
}

/** @param {string} id */
const rgbOf = (id) => getColour(id).rgb;
/** @param {string} id */
const hexOf = (id) => getColour(id).hex;
const geomPoly = (shape) => (shape.type === 'circle' ? circlePolygon(shape.cx, shape.cy, shape.r, 48) : shape.points);

/**
 * Build one candidate composition around a structural strategy.
 * @param {import('../core/rng.js').Rng} rng
 * @param {any} input
 * @param {string} structural
 */
export function buildCandidate(rng, input, structural) {
  const first = buildCandidateWith(rng, input, structural, 0);
  const bottomBlock = (spec) => { const b = spec?.textSlots.find((t) => t.id === 'fine'); return !!b && b.box.y + b.box.h / 2 > input.poster.height * 0.8; };
  if (first ? bottomBlock(first) : !lastReject.startsWith('typography fine-dropped')) return first;
  // The fine print is the bottom block at its legible minimum size: if it cannot sit there, retry with a taller bottom border sized to hold it.
  const need = fineBlockHeight(input);
  const taller = need ? buildCandidateWith(rng, input, structural, need) : null;
  return taller || first;
}

/** Height of the mandatory fine print set at its minimum size across the poster width, plus band padding. */
function fineBlockHeight(input) {
  const { poster, style, texts } = input;
  const f = mandatoryFineOnly(texts) || texts.fine;
  if (!f?.text) return 0;
  const md = Math.min(poster.width, poster.height);
  const size = md * FINE_MIN_FRAC;
  const fit = fitText(f.text, poster.width * 0.84, 1e6, { fontId: texts.fontId, lang: texts.lang, weight: 400, letterSpacing: 0.03, upper: style.typeCase === 'upper', lineHeight: 1.3, maxLines: 14, minSize: size, maxSize: size });
  return fit ? r2(fit.h / 0.64 + md * 0.012) : 0;
}

function buildCandidateWith(rng, input, structural, minBottom) {
  const { poster, style, palette, texts } = input;
  const W = poster.width, H = poster.height;
  const md = Math.min(W, H);
  const needs = { ...defaultNeeds(poster), ...(input.gameplay || {}) };
  const pass = passableIds(palette);
  const notes = [];

  const border = chooseBorder(rng.fork('border'), poster, style, palette, minBottom, input.version ?? 0);
  const F = border.frame;
  const fmd = Math.min(F.w, F.h);

  // Strategies run in frame-local coordinates, then everything is translated into poster space.
  const plan = {
    W: F.w, H: F.h, md: fmd, style, palette, needs, targetId: pass.target,
    margin: r2(fmd * style.margin * 0.75),
    framework: null, decor: [], textAreas: [], controlHints: [], anchors: [], angles: [0],
    focusPoints: [], claimedCorners: [], overlapPairs: [], route: null, routeSide: 'left',
    ballXs: [], bigPrimary: false, rhythm: null, version: input.version ?? 0,
  };
  STRATEGIES[structural].build(plan, rng.fork('structural'));
  const mods = [];
  const modPool = style.modifiers.filter((m) => STRATEGIES[m]);
  const nMods = rng.weighted([0, 1, 2], (k) => [0.25, 0.5, 0.25][k]);
  for (const m of rng.shuffle(modPool).slice(0, nMods)) {
    STRATEGIES[m].build(plan, rng.fork(`mod-${m}`));
    mods.push(m);
  }
  const decorCount = Math.round(style.decorDensity * 3);
  for (const d of rng.shuffle(style.decor.filter((k) => DECOR[k])).slice(0, decorCount)) DECOR[d](plan, rng.fork(`decor-${d}`));

  translatePlan(plan, F.x, F.y);
  plan.W = W; plan.H = H; plan.md = md; plan.frame = F;
  addOverlaps(plan);

  // In-frame geometry is clipped to the frame and classified by colour; border artwork never collides.
  const frameDecor = clipToFrame(plan.decor, F).map((d) => tagGeometry(d, pass));
  plan.decor = frameDecor;
  const borderArt = buildBorderArt(border, poster, rng.fork('borderart'), palette);

  // Text areas: strategy areas (in frame) plus border bands and edges.
  const bAreas = borderTextAreas(border, poster, needs.iconSize);
  let typo = typesetAll(plan, rng.fork('type'), texts, bAreas);
  let fineTrim = null;
  if (!typo && typesetAll.lastFail === 'fine-dropped') {
    // The fine print cannot be set at its minimum legible size: drop optional lines, never mandatory ones.
    fineTrim = mandatoryFineOnly(texts);
    if (fineTrim) typo = typesetAll(plan, rng.fork('type'), { ...texts, fine: fineTrim }, bAreas);
    if (!typo) fineTrim = null;
  }
  if (!typo) return reject(input, structural, `typography ${typesetAll.lastFail ?? 'no-main'}`);
  assignTextColours(plan, typo.blocks, borderArt);

  const zones = { protected: [], restricted: [], open: [] };
  for (const b of typo.blocks) {
    const z = textZoneFor(b, { contrast: b._contrast, minDim: md, objectDensity: needs.objectDensity });
    b.protection = z.protection;
    if (z.protectedPoly) zones.protected.push({ poly: z.protectedPoly, source: `text:${b.id}` });
    zones.restricted.push({ poly: z.restricted.poly, tolerance: z.restricted.tolerance, source: `text:${b.id}` });
  }

  // Ball start: reserved as a compositional element, clear of solid fixed geometry and text.
  const ball = chooseBallStart(plan, rng.fork('ball'), typo.blocks, zones);
  if (!ball) return reject(input, structural, 'ball-start');
  if (ball.knockout) carveKnockout(plan, ball, notes);
  delete ball.knockout;
  zones.protected.push({ poly: circlePolygon(ball.x, ball.y, ball.r * 1.6, 24), source: 'ball' });

  // Fixed geometry must not make the frame impassable before any gameplay is added.
  const feas = ensurePassable(plan, ball, pass, notes);
  if (!feas.ok) return reject(input, structural, 'impassable');

  const swatchSlot = needs.swatch ? placeSwatch(plan, rng.fork('swatch'), typo.blocks, zones, bAreas) : null;
  if (swatchSlot) zones.protected.push({ poly: rectPoly(swatchSlot), source: 'swatch' });
  let controls = placeControls(plan, rng.fork('controls'), zones, swatchSlot, bAreas, borderArt, border.colour);
  if (!controls) return reject(input, structural, 'controls');
  if (plan.version >= 1) controls = splitControlsV1(plan, rng.fork('v1split'), zones, controls, bAreas, borderArt, border.colour);
  zones.protected.push({ poly: rectPoly(controls.slot), source: 'controls' });
  for (const g of controls.split || []) if (g.slot !== controls.slot) zones.protected.push({ poly: rectPoly(g.slot), source: 'controls' });

  // Free space inside the frame for parking interactive pieces, and open zones.
  const cell = md / 48;
  const occ = new Occupancy(W, H, cell);
  occ.blockRect(rect(0, 0, W, F.y + md * 0.015));
  occ.blockRect(rect(0, F.y + F.h - md * 0.015, W, H));
  occ.blockRect(rect(0, 0, F.x + md * 0.015, H));
  occ.blockRect(rect(F.x + F.w - md * 0.015, 0, W, H));
  for (const z of zones.protected) occ.blockPoly(z.poly);
  const occFree = occ.clone();
  for (const d of plan.decor) if (d.collision === 'solid') occFree.blockPoly(geomPoly(d.shape));
  const occOpen = occFree.clone();
  for (const z of zones.restricted) occOpen.blockPoly(z.poly);
  zones.open = occOpen.freeRects(md * 0.08, md * 0.08, 14);
  const occPark = occFree.clone();
  occPark.blockRect(plan.route);
  const parking = occPark.freeRects(needs.parkingMin, needs.parkingMin, needs.parkingCount + 3);
  if (parking.length < needs.parkingCount) return reject(input, structural, 'parking');
  const routeOcc = new Occupancy(W, H, cell);
  for (const z of zones.protected) if (z.source !== 'ball') routeOcc.blockPoly(z.poly);
  for (const d of plan.decor) if (d.collision === 'solid') routeOcc.blockPoly(geomPoly(d.shape));
  const routeClear = routeClearance(routeOcc, plan.route, F);

  const anchors = plan.anchors.filter((a) => pointInRect(F, a.x, a.y) && !zones.protected.some((z) => pointInPolygon([a.x, a.y], z.poly)));

  const decorAll = [...plan.decor, ...borderArt].sort((a, b) => a.z - b.z);
  const spec = {
    strategyIds: [structural, ...mods],
    framework: plan.framework,
    border: { kind: border.kind, bands: border.bands, colour: border.colour, rule: border.rule, ruleWidth: border.ruleWidth },
    frame: F,
    background: palette.background,
    passable: pass,
    decor: decorAll,
    fixedGeometry: plan.decor.map((d) => d.id),
    borderArt: borderArt.map((d) => d.id),
    fineTrim,
    textSlots: typo.blocks.map(stripPrivate),
    primary: typo.primary,
    zones,
    ball,
    destination: { kind: 'frame-bottom', y: r2(F.y + F.h), x0: F.x, x1: r2(F.x + F.w) },
    gameplayRegions: { route: plan.route, routeSide: plan.routeSide, parking, anchors, angles: plan.angles.map((a) => r2(a * 1000) / 1000), routeClear },
    controlSlot: controls.slot,
    controls,
    swatchSlot,
    metrics: { freeFraction: r2(occFree.freeFraction()), typeIssues: typo.issues, passRepairs: feas.repairs },
    scores: { design: 0, gameplay: 0, total: 0, candidates: 0 },
    notes,
  };
  const sc = scoreComposition(spec, { poster, style, palette, needs });
  spec.scores = { design: sc.design, gameplay: sc.gameplay, total: sc.total, candidates: 0 };
  spec.notes = notes.concat(sc.notes);
  spec.metrics = { ...spec.metrics, ...sc.metrics };
  return spec;
}

/** Record why a candidate was dropped (input.rejections, when provided). */
let lastReject = '';
function reject(input, structural, reason) {
  lastReject = reason;
  if (input.rejections) input.rejections.push(`${structural}:${reason}`);
  return null;
}

/** Cut a circular clearance out of solid fixed geometry around the reserved ball start. */
function carveKnockout(plan, ball, notes) {
  const disc = circlePolygon(ball.x, ball.y, ball.r * 1.45, 32);
  const out = [];
  for (const d of plan.decor) {
    if (d.collision !== 'solid' || overlapArea(geomPoly(d.shape), disc) <= 0) { out.push(d); continue; }
    const base = d.holes ? [geomPoly(d.shape), ...d.holes] : [geomPoly(d.shape)];
    const parts = clipDifference(base, disc);
    parts.forEach((poly, i) => {
      const ring = poly[0].slice(0, -1).map(([x, y]) => [r2(x), r2(y)]);
      if (ring.length < 3 || polygonArea(ring) < 4) return;
      const holes = poly.length > 1 ? poly.slice(1).map((h) => h.slice(0, -1).map(([x, y]) => [r2(x), r2(y)])) : undefined;
      out.push({ ...d, id: parts.length > 1 ? d.id + "k" + i : d.id, shape: { type: "polygon", points: ring }, holes });
    });
    notes.push("knockout around ball start cut " + d.id);
  }
  plan.decor = out;
}

/** Move every frame-local coordinate in the plan by (dx, dy). */
function translatePlan(plan, dx, dy) {
  const P = ([x, y]) => [r2(x + dx), r2(y + dy)];
  const R = (r) => rect(r.x + dx, r.y + dy, r.w, r.h);
  const fw = plan.framework;
  fw.grid = { ...fw.grid, xs: fw.grid.xs.map((x) => r2(x + dx)), ys: fw.grid.ys.map((y) => r2(y + dy)), margin: fw.grid.margin, offset: [r2(dx), r2(dy)] };
  fw.axes = (fw.axes || []).map((a) => ({ x1: r2(a.x1 + dx), y1: r2(a.y1 + dy), x2: r2(a.x2 + dx), y2: r2(a.y2 + dy) }));
  if (fw.centre) fw.centre = P(fw.centre);
  for (const d of plan.decor) {
    if (d.shape.type === 'circle') d.shape = { type: 'circle', cx: r2(d.shape.cx + dx), cy: r2(d.shape.cy + dy), r: d.shape.r };
    else d.shape = { type: 'polygon', points: d.shape.points.map(P) };
  }
  for (const a of plan.textAreas) a.rect = R(a.rect);
  for (const h of plan.controlHints) h.rect = R(h.rect);
  for (const a of plan.anchors) { a.x = r2(a.x + dx); a.y = r2(a.y + dy); }
  plan.focusPoints = plan.focusPoints.map(P);
  plan.route = R(plan.route);
  plan.ballXs = plan.ballXs.map((x) => r2(x + dx));
  if (plan.rhythm) plan.rhythm.line = r2(plan.rhythm.line + (plan.rhythm.horiz ? dy : dx));
}

/** Overlap pairs drawn as a third flat colour (intersection polygon). */
function addOverlaps(plan) {
  for (const p of plan.overlapPairs) {
    const a = plan.decor[p.a], b = plan.decor[p.b];
    if (!a || !b) continue;
    for (const poly of clipIntersection(geomPoly(a.shape), geomPoly(b.shape))) {
      const ring = poly[0].slice(0, -1).map(([x, y]) => [r2(x), r2(y)]);
      if (ring.length >= 3) addDecor(plan, { type: 'polygon', points: /** @type {any} */ (ring) }, p.colour, Math.max(a.z, b.z) + 0.05, 'figure');
    }
  }
}

/** Clip shapes to the frame; circles fully inside stay circles. Multi-part results become separate shapes. */
function clipToFrame(decor, F) {
  const fp = rectPoly(F);
  const out = [];
  for (const d of decor) {
    if (d.shape.type === 'circle') {
      const { cx, cy, r } = d.shape;
      if (cx - r >= F.x && cx + r <= F.x + F.w && cy - r >= F.y && cy + r <= F.y + F.h) { out.push(d); continue; }
    } else if (d.shape.points.every(([x, y]) => x >= F.x && x <= F.x + F.w && y >= F.y && y <= F.y + F.h)) { out.push(d); continue; }
    const parts = clipIntersection(geomPoly(d.shape), fp);
    parts.forEach((poly, i) => {
      const ring = poly[0].slice(0, -1).map(([x, y]) => [r2(x), r2(y)]);
      if (ring.length < 3 || polygonArea(ring) < 4) return;
      out.push({ ...d, id: parts.length > 1 ? `${d.id}_${i}` : d.id, shape: { type: 'polygon', points: ring }, holes: poly.length > 1 ? poly.slice(1).map((h) => h.slice(0, -1).map(([x, y]) => [r2(x), r2(y)])) : undefined });
    });
  }
  return out;
}

/** In-frame fixed geometry: collision follows the displayed colour; composition pieces are never interactive. */
function tagGeometry(d, pass) {
  const passable = d.colour === pass.background || (pass.target && d.colour === pass.target);
  return { ...d, layer: 'frame', interactive: false, collision: passable ? 'passable' : 'solid', colourRole: d.colour === pass.target ? 'target' : d.colour === pass.background ? 'background' : 'structure' };
}

/** Border fill bands, optional frame keyline and a small accent detail in a thick band. */
function buildBorderArt(border, poster, rng, palette) {
  const out = [];
  const add = (r, colour, z, role) => out.push({ id: `b${out.length}`, shape: { type: 'polygon', points: rectPoly(r) }, colour, z, role, texture: null, layer: 'border', interactive: false, collision: 'none' });
  if (border.colour !== palette.background) for (const r of border.bandRects) if (r.w > 0 && r.h > 0) add(r, border.colour, 20, 'border');
  if (border.rule) {
    const F = border.frame, t = border.ruleWidth;
    add(rect(F.x - t, F.y - t, F.w + 2 * t, t), border.rule, 21, 'rule');
    add(rect(F.x - t, F.y + F.h, F.w + 2 * t, t), border.rule, 21, 'rule');
    add(rect(F.x - t, F.y, t, F.h), border.rule, 21, 'rule');
    add(rect(F.x + F.w, F.y, t, F.h), border.rule, 21, 'rule');
  }
  const thickSide = Object.entries(border.bands).find(([, v]) => v >= Math.min(poster.width, poster.height) * 0.1);
  if (thickSide && rng.chance(0.5)) {
    const [side, t] = thickSide;
    const s = t * 0.28;
    const cands = [palette.accent, palette.ink, palette.paper].filter((c) => c && c !== border.colour);
    if (cands.length) {
      const c = rng.pick(cands);
      const F = border.frame;
      const r = side === 'bottom' ? rect(F.x + F.w - s, poster.height - t + (t - s) / 2, s, s)
        : side === 'top' ? rect(F.x + F.w - s, (t - s) / 2, s, s)
          : side === 'left' ? rect((t - s) / 2, F.y + F.h - s, s, s) : rect(poster.width - t + (t - s) / 2, F.y + F.h - s, s, s);
      add(r, c, 22, 'detail');
    }
  }
  return out;
}

/** Decide primary (≈50/50 colour vs level, sometimes both) and lay out every tier, including border text. */
function typesetAll(plan, rng, texts, bAreas) {
  typesetAll.lastFail = null;
  const st = plan.style;
  const hasAlt = plan.textAreas.some((a) => a.use === 'alt');
  const bands = bAreas.filter((a) => a.use === 'band');
  const edges = bAreas.filter((a) => a.use === 'edge');
  let primary = texts.primary ?? rng.weighted(['colour', 'level', 'both'], (k) => (k === 'both' ? (hasAlt || bands.length ? 0.22 : 0.1) : 0.5));

  /** @type {{id:string, tier:string, role:string, text:string}[]} */
  const items = [];
  if (texts.primaryText) {
    // §3.5 explicit primary/secondary (copy module); level number / colour name drop to tertiary when absent.
    primary = texts.primaryText.kind === 'colour' ? 'colour' : texts.primaryText.kind === 'level' ? 'level' : 'other';
    items.push({ id: 'primary', tier: 'primary', role: texts.primaryText.kind || 'title', text: texts.primaryText.text });
    const shown = [texts.primaryText.kind];
    if (texts.secondary) { items.push({ id: 'secondary', tier: 'secondary', role: texts.secondary.role || 'word', text: texts.secondary.text }); shown.push(texts.secondary.role); }
    if (texts.level && !shown.includes('level') && texts.showLevel !== false) items.push({ id: 'level', tier: 'tertiary', role: 'level', text: texts.level.text });
    if (texts.colour && texts.showColour && !shown.includes('colour') && !shown.includes('palette')) items.push({ id: 'colour', tier: 'tertiary', role: 'colour', text: texts.colour.text });
  } else if (primary === 'both') {
    items.push({ id: 'colour', tier: 'primary', role: 'colour', text: texts.colour.text });
    items.push({ id: 'level', tier: 'primary', role: 'level', text: texts.level.text });
    if (texts.secondary) items.push({ id: 'secondary', tier: 'secondary', role: texts.secondary.role || 'title', text: texts.secondary.text });
  } else {
    const p = primary === 'colour' ? texts.colour : texts.level;
    const s = primary === 'colour' ? texts.level : texts.colour;
    items.push({ id: primary, tier: 'primary', role: primary, text: p.text });
    items.push({ id: primary === 'colour' ? 'level' : 'colour', tier: 'secondary', role: primary === 'colour' ? 'level' : 'colour', text: s.text });
    if (texts.secondary) items.push({ id: 'title', tier: 'tertiary', role: texts.secondary.role || 'title', text: texts.secondary.text });
  }
  if (texts.tertiary) items.push({ id: 'tertiary', tier: 'tertiary', role: texts.tertiary.role || 'instruction', text: texts.tertiary.text });
  if (texts.fine?.text) items.push({ id: 'fine', tier: 'fine', role: 'fine', text: texts.fine.text });
  (texts.meta || []).forEach((m, i) => items.push({ id: `meta${i}`, tier: 'fine', role: m.role || 'meta', text: m.text }));

  const md = plan.md;
  const upperAll = st.typeCase === 'upper';
  const latin = !['ja', 'ko', 'hi'].includes(texts.lang);
  const caseText = (t, tier) => {
    if (!latin) return t;
    if (st.typeCase === 'lower' && tier !== 'fine' && !/^#/.test(t)) return t.toLowerCase();
    return t;
  };
  const weights = { primary: st.primaryWeight, secondary: Math.max(400, Math.min(700, st.primaryWeight - 200)), tertiary: 500, fine: 400 };
  const lineH = { primary: 0.92, secondary: 1.05, tertiary: 1.2, fine: 1.3 };
  const ls = { primary: st.letterSpacing, secondary: st.letterSpacing + 0.02, tertiary: upperAll ? 0.06 : 0.01, fine: 0.03 };

  const main = plan.textAreas.find((a) => a.use === 'main');
  const alt = plan.textAreas.find((a) => a.use === 'alt');
  const auxes = plan.textAreas.filter((a) => a.use === 'aux');
  const column = auxes.find((a) => a.column);
  const aux = auxes.find((a) => !a.column) || column;
  const bigBands = bands.filter((b) => Math.min(b.rect.w, b.rect.h) >= md * 0.11);
  const band = bigBands.length ? rng.pick(bigBands) : bands.length ? rng.pick(bands) : null;
  if (!main) return null;
  if (band && band.rect.h > band.rect.w * 2) {
    const i = bands.indexOf(band);
    bands[i] = { ...band, rotation: band.side === 'right' ? Math.PI / 2 : -Math.PI / 2, align: 'left' };
    if (bigBands.includes(band)) bigBands[bigBands.indexOf(band)] = bands[i];
  }
  const bandArea = band ? bands.find((b) => b.id === band.id) : null;
  const v1 = (plan.version ?? 0) >= 1;
  const primaryHome = bandArea && bigBands.includes(bandArea) && (v1 ? rng.fork('v1home').chance(0.85) : rng.chance(0.45)) ? bandArea : main;
  // ver 1: the main text size varies much more between posters (Leis item b).
  const primaryScale = v1 ? rng.fork('v1psize').pick([0.32, 0.45, 0.6, 0.8, 1, 1.15]) : 1;
  const otherBig = primaryHome === bandArea ? main : bandArea;

  /** @type {Map<any, typeof items>} */
  const byArea = new Map();
  // Fine print is the bottom text block (prompt §3.4): the lowest upright area wide enough to hold a line, border bottom first.
  // It must also be able to hold the fine print at its legible minimum size (one line in a thin edge, else a stacked block).
  const fineItem = items.find((i) => i.role === 'fine');
  const holdsFine = (a) => {
    if (!fineItem) return true;
    const isEdge = a.use === 'edge';
    const f = fitText(caseText(fineItem.text, 'fine'), a.rect.w, isEdge ? a.rect.h : 1e6, { fontId: texts.fontId, lang: texts.lang, weight: weights.fine, letterSpacing: ls.fine, upper: false, lineHeight: lineH.fine, maxLines: isEdge ? 1 : FINE_MAX_LINES_HARD, minSize: md * FINE_MIN_FRAC, maxSize: md * FINE_MIN_FRAC });
    return !!f && (isEdge || f.h <= a.rect.h * 0.8);
  };
  const lowest = (a, b) => ((b.side === 'bottom' ? md : 0) + b.rect.y + b.rect.h) - ((a.side === 'bottom' ? md : 0) + a.rect.y + a.rect.h);
  const fineCands = [main, alt, ...auxes, ...bands, ...edges].filter((a) => a && Math.abs(a.rotation || 0) < 1e-6 && a.rect.w >= md * 0.35).sort(lowest);
  const fineHome = fineCands.find(holdsFine) || fineCands[0] || null;
  const put = (area, it) => { if (!byArea.has(area)) byArea.set(area, []); byArea.get(area).push(it); };
  const edgeQueue = rng.shuffle(edges);
  for (const it of items) {
    if (it.tier === 'primary') {
      if (primary === 'both' && it.role === 'level') put(alt || otherBig || primaryHome, it);
      else put(primaryHome, it);
    } else if (it.tier === 'secondary') put(primary === 'both' ? (aux || otherBig || primaryHome) : primaryHome, it);
    else if (it.tier === 'tertiary' && it.role === 'title' && otherBig && otherBig.use === 'band' && rng.chance(0.8)) put(otherBig, it);
    else if (it.tier === 'tertiary' && it.role === 'level') {
      // The level number must stay legible: never in a thin edge row; only areas that can hold it at a real size.
      const roomy = [aux, otherBig, column].filter((a) => a && Math.min(a.rect.w, a.rect.h) >= md * 0.09);
      put(rng.pick([primaryHome, ...roomy]), it);
    } else if (it.tier === 'tertiary') put(column && rng.chance(0.5) ? column : (aux || otherBig ? rng.pick([aux, otherBig].filter(Boolean)) : primaryHome), it);
    else if (it.role === 'fine' && fineHome) put(fineHome, it);
    else if (it.role !== 'fine' && edgeQueue.length) put(edgeQueue.shift(), it);
    else put(rng.pick([aux, otherBig, ...edgeQueue.slice(0, 1)].filter(Boolean)) || main, it);
  }

  const blocks = [];
  const issues = [];
  /** @type {Record<string, number>} */
  const sizeOf = {};
  const areaOrder = [primaryHome, alt, otherBig, aux, column, ...edges].filter(Boolean);
  for (const area of byArea.keys()) if (!areaOrder.includes(area)) areaOrder.push(area);
  const seen = new Set();
  for (const area of areaOrder) {
    if (seen.has(area)) continue;
    seen.add(area);
    const list = byArea.get(area);
    if (!list || !list.length) continue;
    const res = stackInArea(plan, area, list, { sizeOf, weights, lineH, ls, upperAll, caseText, lang: texts.lang, fontId: texts.fontId, md, primaryMode: primary, fineMaxLines: texts.fineMaxLines, primaryScale });
    if (!res) {
      const required = list.filter((i) => i.tier === 'primary' || i.tier === 'secondary');
      if (required.length) { typesetAll.lastFail = `${area.use}${area.side ? '-' + area.side : ''}:${list.map((i) => i.tier[0] + ':' + i.text.length).join(',')}:${Math.round(area.rect.w)}x${Math.round(area.rect.h)}@${Math.round((area.rotation || 0) * 57)} ${stackFit.fail}`; return null; }
      issues.push(`dropped ${list.map((i) => i.id).join(',')}`);
      continue;
    }
    blocks.push(...res.blocks);
    if (res.dropped.length) issues.push(`dropped ${res.dropped.join(',')}`);
  }
  if (texts.fineRequired && texts.fine?.text && !blocks.some((b) => b.id === 'fine')) { typesetAll.lastFail = 'fine-dropped'; return null; }
  return { blocks, primary, issues };
}

/** The fine print reduced to its mandatory lines, or null when nothing would change. */
function mandatoryFineOnly(texts) {
  const f = texts.fine;
  if (!f?.lines?.length || !f.mandatorySetIds?.length) return null;
  const lines = f.lines.filter((l) => f.mandatorySetIds.includes(l.setId));
  if (!lines.length || lines.length === f.lines.length) return null;
  return { ...f, lines, text: lines.map((l) => l.text).join(texts.lang === 'ja' ? '' : ' ') };
}

/** Smallest fine-print size as a fraction of the poster short side: 9 CSS px on a 375 px wide portrait phone. */
const FINE_MIN_FRAC = 9 / 375;
const FINE_MAX_LINES_HARD = 9;

/** Stack several items in one area (local frame along the area's rotation), sizes descending by tier. */
function stackInArea(plan, area, list, o) {
  const rot = area.rotation || 0;
  const quarter = Math.abs(Math.abs(rot) - Math.PI / 2) < 1e-6;
  /** @type {{aw:number, ah:number}[]} */
  const frames = [];
  if (rot === 0) frames.push({ aw: area.rect.w, ah: area.rect.h });
  else if (quarter) frames.push({ aw: area.rect.h, ah: area.rect.w });
  else for (const asp of [1.6, 2.4, 3.5, 5, 7]) { const b = maxRotatedBox(area.rect.w, area.rect.h, rot, asp); frames.push({ aw: b.w, ah: b.h }); }
  let best = null;
  for (const f of frames) {
    const r = stackFit(plan, area, list, f.aw, f.ah, o);
    if (r && (!best || r.score > best.score)) best = { ...r, aw: f.aw, ah: f.ah };
  }
  if (!best) return null;
  const [cx, cy] = [area.rect.x + area.rect.w / 2, area.rect.y + area.rect.h / 2];
  const c = Math.cos(rot), s = Math.sin(rot);
  const blocks = [];
  for (const it of best.placed) {
    const lu = it.u + it.w / 2 - best.aw / 2, lv = it.v + it.h / 2 - best.ah / 2;
    const wx = cx + lu * c - lv * s, wy = cy + lu * s + lv * c;
    o.sizeOf[it.item.tier] = Math.max(o.sizeOf[it.item.tier] || 0, it.size);
    blocks.push({
      id: it.item.id, tier: it.item.tier, role: it.item.role, text: it.text, lang: o.lang,
      box: rect(wx - it.w / 2, wy - it.h / 2, it.w, it.h), rotation: r2(rot * 10000) / 10000,
      fontId: o.fontId, weight: o.weights[it.item.tier], italic: false, size: it.size, lineHeight: o.lineH[it.item.tier],
      letterSpacing: r2(o.ls[it.item.tier] * 1000) / 1000, upper: it.upper, align: area.align, vAlign: area.vAlign,
      colour: '#000000', protection: 'protected', maxLines: it.lines.length, lines: it.lines,
      layer: area.side ? 'border' : 'frame', _bg: area.bg, _area: area.id,
    });
  }
  return { blocks, dropped: best.dropped };
}

/** Fit a list of items into aw×ah, top-down by tier, respecting the size hierarchy. */
function stackFit(plan, area, list, aw, ah, o) {
  const md = o.md;
  const items = list.slice().sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier));
  const st = plan.style;
  const placed = [];
  const dropped = [];
  let usedH = 0;
  const gapFor = (size) => Math.max(md * 0.012, Math.min(size * 0.3, md * 0.045));
  const edge = area.use === 'edge' || (area.use === 'band' && aw / ah > 4 && !list.some((i) => i.role === 'fine'));
  const rowW = { primary: 3, secondary: 1.7, tertiary: 1.3, fine: 1 };
  const rowSum = items.slice(0, 3).reduce((s2, it) => s2 + rowW[it.tier], 0);
  let rowU = 0;
  /** Height the fine print needs at its legible minimum size, so larger tiers leave room for it. */
  const fineNeed = (r) => {
    const f = fitText(o.caseText(r.text, 'fine'), aw, 1e6, { fontId: o.fontId, lang: o.lang, weight: o.weights.fine, letterSpacing: o.ls.fine, upper: false, lineHeight: o.lineH.fine, maxLines: FINE_MAX_LINES_HARD, minSize: md * FINE_MIN_FRAC, maxSize: md * FINE_MIN_FRAC });
    return f ? f.h + md * 0.012 : 0;
  };
  for (let k = 0; k < items.length; k++) {
    const it = items[k];
    const tier = it.tier;
    const text = o.caseText(it.text, tier);
    const upper = (o.upperAll && tier !== 'fine' && !['ja', 'ko', 'hi'].includes(o.lang)) || (edge && /^[\x20-\x7e]*$/.test(text) && st.typeCase === 'upper');
    const rest = items.slice(k + 1);
    const reserve = rest.reduce((s, r) => s + Math.max(md * 0.045 + (r.tier === 'secondary' ? md * 0.03 : r.tier === 'tertiary' ? md * 0.022 : r.tier === 'primary' ? ah * 0.3 : md * 0.015), r.tier === 'fine' && !edge ? fineNeed(r) : 0), 0);
    const gap = placed.length ? gapFor(placed[placed.length - 1].size) : 0;
    const avail = edge ? ah : ah - usedH - gap - reserve;
    if (avail <= 0) { if (tier === 'fine' || tier === 'tertiary') { dropped.push(it.id); continue; } stackFit.fail = `${tier} avail${Math.round(avail)}`; return null; }
    let minS, maxS, maxLines;
    const pSize = o.sizeOf.primary || placed.find((p) => p.item.tier === 'primary')?.size;
    const sSize = o.sizeOf.secondary || placed.find((p) => p.item.tier === 'secondary')?.size;
    const tSize = o.sizeOf.tertiary || placed.find((p) => p.item.tier === 'tertiary')?.size;
    if (tier === 'primary') {
      maxS = md * 0.45 * (area.scaleBoost || 1) * (o.primaryScale ?? 1);
      if (o.primaryMode === 'both' && pSize) { maxS = pSize * 1.15; minS = pSize * 0.6; } else minS = md * 0.045;
      maxLines = area.primaryLines ?? (text.length > 10 ? 2 : 1);
    } else if (tier === 'secondary') {
      maxS = pSize ? pSize / st.typeScale : md * 0.09;
      minS = md * 0.024;
      maxLines = 2;
    } else if (tier === 'tertiary') {
      maxS = area.use === 'band' && it.role === 'title' ? md * 0.075 : Math.min(sSize ? sSize * 0.82 : md * 0.05, md * 0.05);
      minS = it.role === 'level' ? md * 0.04 : md * 0.026;
      maxLines = 3;
    } else {
      maxS = Math.min(tSize ? tSize * 0.78 : md * 0.022, md * 0.022);
      minS = md * FINE_MIN_FRAC;
      maxLines = edge ? 1 : Math.max(o.fineMaxLines ?? 5, FINE_MAX_LINES_HARD);
      if (o.fineMaxLines && !edge) maxS = Math.min(maxS, md * (0.026 - 0.002 * o.fineMaxLines));
    }
    if (maxS < minS) maxS = minS;
    if (edge) {
      // Row layout along a band or edge: one line per item, segments weighted by tier.
      if (placed.length >= 3) { if (tier === 'primary' || tier === 'secondary') return null; dropped.push(it.id); continue; }
      const segW = (aw * rowW[tier]) / rowSum - (items.length > 1 ? md * 0.025 : 0);
      const fit = fitText(text, segW, ah, { fontId: o.fontId, lang: o.lang, weight: o.weights[tier], letterSpacing: o.ls[tier], upper, lineHeight: o.lineH[tier], maxLines: 1, minSize: minS, maxSize: Math.min(maxS, ah * (tier === 'primary' ? 0.95 : 0.7)) });
      if (!fit) { if (tier === 'primary' || tier === 'secondary') return null; dropped.push(it.id); continue; }
      placed.push({ item: it, text, upper, size: fit.size, lines: fit.lines, w: fit.w, h: fit.h, u: rowU, v: (ah - fit.h) / 2 });
      rowU += fit.w + md * 0.035;
      continue;
    }
    const fit = fitText(text, aw, avail, {
      fontId: o.fontId, lang: o.lang, weight: o.weights[tier], letterSpacing: o.ls[tier], upper,
      lineHeight: o.lineH[tier], maxLines, minSize: minS, maxSize: maxS, preferFewLines: tier === 'primary',
    });
    if (!fit) {
      if (tier === 'fine' || tier === 'tertiary') { dropped.push(it.id); continue; }
      stackFit.fail = `${tier} nofit ${Math.round(aw)}x${Math.round(avail)} ${Math.round(minS)}-${Math.round(maxS)} '${text}'`;
      return null;
    }
    const u = area.align === 'left' ? 0 : area.align === 'right' ? aw - fit.w : (aw - fit.w) / 2;
    placed.push({ item: it, text, upper, size: fit.size, lines: fit.lines, w: fit.w, h: fit.h, u, v: usedH + gap });
    usedH += gap + fit.h;
  }
  if (!placed.length) return null;
  if (edge && placed.length > 1) {
    const used = placed.reduce((a, p) => a + p.w, 0);
    const gap = (aw - used) / (placed.length - 1);
    let u = 0;
    for (const p of placed) { p.u = u; u += p.w + gap; }
  } else if (edge) placed[0].u = area.align === 'right' ? aw - placed[0].w : area.align === 'center' ? (aw - placed[0].w) / 2 : 0;
  if (!edge) {
    const shift = area.vAlign === 'top' ? 0 : area.vAlign === 'bottom' ? ah - usedH : (ah - usedH) / 2;
    for (const p of placed) p.v += shift;
  }
  const score = placed.reduce((s, p) => s + (p.item.tier === 'primary' ? p.size * 4 : p.size), 0) - dropped.length * md * 0.05;
  return { placed, dropped, score };
}

/** Text colours with contrast against everything under each block; primary may take an accent colour. */
function assignTextColours(plan, blocks, borderArt) {
  const p = plan.palette;
  const cands = [p.ink, p.paper, p.accent, ...(p.active || [])].filter((id, i, a) => id && a.indexOf(id) === i);
  for (const b of blocks) {
    const box = rotatedBox(b.box.x + b.box.w / 2, b.box.y + b.box.h / 2, b.box.w, b.box.h, b.rotation);
    const under = new Set([b._bg]);
    const bArea = b.box.w * b.box.h;
    const layers = b.layer === 'border' ? borderArt : plan.decor;
    for (const d of layers) {
      const poly = geomPoly(d.shape);
      const bb = polyBounds(poly);
      const ext = Math.max(b.box.w, b.box.h);
      if (bb.x > b.box.x + ext + b.box.w || bb.x + bb.w < b.box.x - ext || bb.y > b.box.y + ext + b.box.h || bb.y + bb.h < b.box.y - ext) continue;
      if (overlapArea(box, poly) > bArea * 0.02) under.add(d.colour);
    }
    const large = b.size >= plan.md * 0.04;
    const need = large ? 3 : 4.5;
    // The colour's name is never set in a different hue (it would misdirect the player).
    const named = b.role === 'colour' ? [p.ink, p.paper, p.paperInk, p.target].filter(Boolean) : null;
    const scored = cands.concat(named ?? []).filter((id, i, a) => a.indexOf(id) === i && !under.has(id) && (!named || named.includes(id))).map((id) => {
      const minC = Math.min(...[...under].map((u) => contrastRatio(rgbOf(id), rgbOf(u))));
      let pref = id === p.ink ? 1 : b.role === 'colour' && id === p.target ? 1.3 : id === p.accent ? (b.tier === 'primary' ? 1.25 : 0.9) : id === p.paper ? 0.95 : b.tier === 'primary' ? 1.1 : 0.7;
      if (b.tier === 'fine' || b.tier === 'tertiary') pref = id === p.ink ? 1.2 : pref * 0.9;
      return { id, minC, pref };
    });
    const ok = scored.filter((s) => s.minC >= need).sort((a, c) => c.pref - a.pref || c.minC - a.minC);
    const pick = ok[0] || scored.sort((a, c) => c.minC - a.minC)[0] || { id: p.ink, minC: 1 };
    b.colour = hexOf(pick.id);
    b.colourId = pick.id;
    b._contrast = r2(pick.minC);
    b.underColours = under.size;
  }
}

/**
 * Ball start: upper part of the frame, on a framework x (corridor lines, focal points), at a row line or aligned
 * to nearby type, clear of solid geometry and text; prefers sitting close to (not inside) a form.
 */
function chooseBallStart(plan, rng, blocks, zones) {
  const F = plan.frame, r = plan.needs.ballR;
  const yMin = F.y + r * 2.2, yMax = F.y + Math.max(r * 4, F.h * 0.3);
  const ys = new Set(plan.framework.grid.ys.filter((y) => y >= yMin && y <= yMax).map((y) => r2(y + r)));
  for (const b of blocks) if (b.layer === 'frame' && Math.abs(b.rotation) < 1e-6) for (const y of [b.box.y + r, b.box.y + b.box.h - r]) if (y >= yMin && y <= yMax) ys.add(r2(y));
  ys.add(r2(yMin + (yMax - yMin) * 0.3));
  const xs = new Set(plan.ballXs);
  const R = plan.route;
  for (let f = 0.2; f <= 0.81; f += 0.15) xs.add(r2(R.x + R.w * f));
  for (const a of plan.anchors) if (pointInRect(plan.route, a.x, a.y)) xs.add(r2(a.x));
  const solids = plan.decor.filter((d) => d.collision === 'solid').map((d) => geomPoly(d.shape));
  const lx = plan.framework.grid.xs;
  const cands = [];
  for (const x of xs) for (const y of ys) {
    if (x - r * 1.3 < F.x || x + r * 1.3 > F.x + F.w) continue;
    const clear = solids.every((p) => !pointInPolygon([x, y], p) && pointPolygonDistance([x, y], p) > r * 1.3);
    const disc = circlePolygon(x, y, r * 1.6, 20);
    if (zones.protected.some((z) => overlapArea(disc, z.poly) > 1)) continue;
    const near = solids.length ? Math.min(...solids.map((p) => pointPolygonDistance([x, y], p))) : Infinity;
    let score = 1;
    if (lx.some((l) => Math.abs(l - x) < 2 || Math.abs(l + plan.framework.grid.colW - x) < 2)) score += 0.6;
    if (clear && near < r * 4) score += 0.8; // nested among forms
    if (!clear) score -= 1.2;
    if (plan.ballXs.includes(x)) score += 0.4;
    score += 0.6 * (1 - (y - yMin) / Math.max(1, yMax - yMin));
    cands.push({ x, y, score, clear });
  }
  if (!cands.length) return null;
  cands.sort((a, b) => b.score - a.score || a.x - b.x || a.y - b.y);
  const pick = rng.weighted(cands.slice(0, 5), (c) => Math.exp(c.score * 2));
  const p = plan.palette;
  const options = [p.ink, p.accent, ...(p.active || [])].filter((c, i, a) => c && a.indexOf(c) === i && c !== p.background && c !== plan.targetId);
  const colour = options.map((c) => ({ c, k: contrastRatio(rgbOf(c), rgbOf(p.background)) })).sort((a, b) => b.k - a.k)[0]?.c ?? p.ink;
  return { x: pick.x, y: pick.y, r, colour, hex: hexOf(colour), styleId: plan.style.ballStyle, knockout: !pick.clear };
}

/**
 * Coarse pre-check: can a ball of radius r get from its start to the frame bottom moving down/sideways through
 * fixed passable space? Repairs by recolouring/dropping the largest blocking solid shape in the corridor.
 */
function ensurePassable(plan, ball, pass, notes) {
  let repairs = 0;
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = reachBottom(plan, ball);
    if (res.ok) return { ok: true, repairs };
    const solids = plan.decor.filter((d) => d.collision === 'solid');
    const blocking = solids.map((d) => ({ d, a: overlapArea(geomPoly(d.shape), rectPoly(plan.route)) })).filter((x) => x.a > 0).sort((a, b) => b.a - a.a || (a.d.id < b.d.id ? -1 : 1));
    if (!blocking.length) return { ok: false, repairs };
    const victim = blocking[0].d;
    if (pass.target && victim.role !== 'field') {
      victim.colour = pass.target; victim.collision = 'passable'; victim.colourRole = 'target';
      notes.push(`fixed ${victim.id} recoloured passable (target) to keep the frame traversable`);
    } else {
      plan.decor = plan.decor.filter((d) => d !== victim);
      notes.push(`fixed ${victim.id} removed to keep the frame traversable`);
    }
    repairs++;
  }
  return { ok: reachBottom(plan, ball).ok, repairs };
}

function reachBottom(plan, ball) {
  const F = plan.frame, r = ball.r;
  const cell = r * 0.6;
  const nx = Math.ceil(F.w / cell), ny = Math.ceil(F.h / cell);
  const solids = plan.decor.filter((d) => d.collision === 'solid').map((d) => ({ poly: geomPoly(d.shape), bb: polyBounds(geomPoly(d.shape)) }));
  const free = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = F.x + (i + 0.5) * cell, y = F.y + (j + 0.5) * cell;
    if (x < F.x + r || x > F.x + F.w - r) continue;
    let ok = true;
    for (const s of solids) {
      if (x < s.bb.x - r || x > s.bb.x + s.bb.w + r || y < s.bb.y - r || y > s.bb.y + s.bb.h + r) continue;
      if (pointInPolygon([x, y], s.poly) || pointPolygonDistance([x, y], s.poly) < r) { ok = false; break; }
    }
    free[j * nx + i] = ok ? 1 : 0;
  }
  const si = Math.min(nx - 1, Math.max(0, Math.floor((ball.x - F.x) / cell))), sj = Math.min(ny - 1, Math.max(0, Math.floor((ball.y - F.y) / cell)));
  if (!free[sj * nx + si]) return { ok: false };
  const seen = new Uint8Array(nx * ny);
  const stack = [sj * nx + si];
  seen[stack[0]] = 1;
  const bottomRow = ny - 1 - Math.ceil(r / cell);
  while (stack.length) {
    const k = stack.pop();
    const i = k % nx, j = (k - i) / nx;
    if (j >= bottomRow) return { ok: true };
    for (const [di, dj] of [[0, 1], [1, 0], [-1, 0], [1, 1], [-1, 1]]) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || ii >= nx || jj < 0 || jj >= ny) continue;
      const kk = jj * nx + ii;
      if (!seen[kk] && free[kk]) { seen[kk] = 1; stack.push(kk); }
    }
  }
  return { ok: false };
}

/** Swatch next to the colour text when possible (border or frame), else in a border band or frame corner. */
function placeSwatch(plan, rng, blocks, zones, bAreas) {
  const md = plan.md;
  const colourBlock = blocks.find((b) => b.role === 'colour');
  const size = r2(Math.max(md * 0.05, Math.min(md * rng.pick([0.07, 0.09, 0.11]), colourBlock && colourBlock.layer === 'border' ? colourBlock.box.h * 1.1 : Infinity)));
  const cands = [];
  if (colourBlock) {
    const b = colourBlock.box, rot = colourBlock.rotation;
    const g = (plan.version ?? 0) >= 1 ? Math.max(md * 0.018, (colourBlock.size || 0) * SWATCH_GAP_LETTERS + 1) : md * 0.018;
    const c = Math.cos(rot), s = Math.sin(rot);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    for (const [lu, lv] of [[-b.w / 2 - g - size / 2, 0], [b.w / 2 + g + size / 2, 0], [0, -b.h / 2 - g - size / 2], [0, b.h / 2 + g + size / 2]]) {
      cands.push(rect(cx + lu * c - lv * s - size / 2, cy + lu * s + lv * c - size / 2, size, size));
    }
  }
  for (const a of bAreas.filter((x) => x.use === 'band')) {
    const R = a.rect;
    if (R.h >= size) cands.push(rect(R.x + R.w - size, R.y + (R.h - size) / 2, size, size), rect(R.x, R.y + (R.h - size) / 2, size, size));
  }
  const F = plan.frame, m = md * 0.03;
  for (const [cx, cy] of [[1, 1], [0, 1], [1, 0], [0, 0]]) cands.push(rect(cx ? F.x + F.w - m - size : F.x + m, cy ? F.y + F.h - m - size : F.y + m, size, size));
  const shape = ['bauhaus', 'abstraction', 'op-rhythm'].includes(plan.style.familyId) && rng.chance(0.6) ? 'circle' : 'square';
  // ver 1: a clear gap of one letter width (of that text) between the swatch and every text block (Leis item d).
  const gapOk = (r) => (plan.version ?? 0) < 1 || blocks.every((t) => {
    const dx = Math.max(0, t.box.x - (r.x + r.w), r.x - (t.box.x + t.box.w));
    const dy = Math.max(0, t.box.y - (r.y + r.h), r.y - (t.box.y + t.box.h));
    return Math.hypot(dx, dy) >= (t.size || 0) * SWATCH_GAP_LETTERS;
  });
  for (const r of cands) if (gapOk(r) && slotFree(plan, r, zones, 0)) return { ...r, shape, layer: inFrame(plan, r) ? 'frame' : 'border' };
  return null;
}

/** Swatch-to-text gap in letter widths (ver 1); one letter ≈ 0.6 em. */
export const SWATCH_GAP_LETTERS = 0.6;

/** Controls: icon-only row/column in a thick border band, near the swatch, at a strategy hint, or a frame corner. */
function placeControls(plan, rng, zones, swatch, bAreas, borderArt, borderColour) {
  const s = plan.needs.iconSize;
  const nCtl = plan.needs.controlCount ?? 4;
  const gap = r2(s * 0.3);
  const len = nCtl * s + (nCtl - 1) * gap;
  const tries = [];
  const pad = plan.md * 0.02;
  const bandTries = [];
  for (const a of bAreas.filter((x) => x.canHoldControls)) {
    const R = a.rect;
    const horiz = a.side === 'top' || a.side === 'bottom';
    if (horiz) bandTries.push({ r: rect(R.x + R.w - len, R.y + (R.h - s) / 2, len, s), o: 'row', near: 'border' }, { r: rect(R.x, R.y + (R.h - s) / 2, len, s), o: 'row', near: 'border' });
    else bandTries.push({ r: rect(R.x + (R.w - s) / 2, R.y + R.h - len, s, len), o: 'column', near: 'border' }, { r: rect(R.x + (R.w - len) / 2, R.y + R.h - s, len, s), o: 'row', near: 'border' });
  }
  if (rng.chance(0.6)) tries.push(...bandTries);
  if (swatch && rng.chance(0.45)) {
    tries.push({ r: rect(swatch.x + swatch.w + pad, swatch.y + (swatch.h - s) / 2, len, s), o: 'row', near: 'swatch' });
    tries.push({ r: rect(swatch.x - pad - len, swatch.y + (swatch.h - s) / 2, len, s), o: 'row', near: 'swatch' });
    tries.push({ r: rect(swatch.x + (swatch.w - s) / 2, swatch.y + swatch.h + pad, s, len), o: 'column', near: 'swatch' });
  }
  for (const h of plan.controlHints) {
    if (h.exact) { tries.push({ r: h.rect, o: h.orientation, near: 'corner' }); continue; }
    const hr = h.rect;
    const y = hr.y + (hr.h - s) / 2;
    const x = h.align === 'right' ? hr.x + hr.w - len : h.align === 'center' ? hr.x + (hr.w - len) / 2 : hr.x;
    tries.push({ r: rect(x, y, len, s), o: 'row', near: 'margin' });
  }
  tries.push(...bandTries);
  const F = plan.frame, m = plan.md * 0.025;
  for (const [cx, cy] of [[0, 1], [1, 1], [0, 0], [1, 0]]) {
    tries.push({ r: rect(cx ? F.x + F.w - m - len : F.x + m, cy ? F.y + F.h - m - s : F.y + m, len, s), o: 'row', near: 'corner' });
    tries.push({ r: rect(cx ? F.x + F.w - m - s : F.x + m, cy ? F.y + F.h - m - len : F.y + m, s, len), o: 'column', near: 'corner' });
  }
  let fallback = null;
  for (const t of tries) {
    if (!slotFree(plan, t.r, zones, plan.md * 0.006)) continue;
    const layer = inFrame(plan, t.r) ? 'frame' : 'border';
    const base = layer === 'frame' ? plan.palette.background : borderColour;
    const layerShapes = layer === 'frame' ? plan.decor : borderArt;
    const under = underColour(layerShapes, t.r, base);
    const unders = underColours(layerShapes, t.r, base);
    const p = plan.palette;
    const ids = [p.ink, p.paper, p.accent, ...(p.active || [])].filter((id, i, arr) => id && arr.indexOf(id) === i && !unders.includes(id));
    const pick = pickControlColour(unders.map(hexOf), ids.map(hexOf));
    const best = { id: ids.find((id) => hexOf(id) === pick.hex) ?? null, hex: pick.hex, c: pick.contrast };
    const iconStyle = plan.style.iconStyle;
    const bgChip = iconStyle === 'block' || iconStyle === 'cutout';
    const res = {
      slot: t.r, orientation: t.o, iconStyle, iconSize: s, gap, placement: t.near, layer,
      colour: bgChip ? hexOf(under) : best.hex, colourId: bgChip ? under : best.id,
      bg: bgChip ? best.hex : null, bgId: bgChip ? best.id : null, localBg: hexOf(under), pickHex: best.hex, contrast: r2(best.c), dimmedContrast: r2(pick.dimmed),
    };
    // First free slot whose icons reach 4.5:1 (their disabled state then stays near 2:1) against everything under them; else the best one seen.
    if (pick.contrast >= PREFERRED_CONTRAST) { const { pickHex: _p, ...out } = res; return out; }
    if (!fallback || res.contrast > fallback.contrast) fallback = res;
  }
  if (!fallback) return null;
  if (fallback.contrast < ICON_MIN_CONTRAST) return platedControls(fallback);
  const { pickHex: _p, ...out } = fallback;
  return out;
}

/** No free slot gives 3:1 against a mixed background: draw the glyph on a solid disc so its contrast is guaranteed. */
/**
 * ver 1: sometimes split the buttons into two groups on different sides (Leis item c). split[i] = {slot, orientation, from, count}
 * over the button order; slot stays the first group's slot. The second group needs the same backgrounds, so contrast holds.
 */
function splitControlsV1(plan, rng, zones, c0, bAreas, borderArt, borderColour) {
  const n = plan.needs.controlCount ?? 4;
  const under = (r, layer) => underColours(layer === 'frame' ? plan.decor : borderArt, r, layer === 'frame' ? plan.palette.background : borderColour);
  // Backdrop colours behind the buttons (hex), so the runtime picks a button colour with 3:1 against each.
  const c = { ...c0, backdrops: [...new Set(under(c0.slot, c0.layer).map(hexOf))] };
  if (n < 2 || c.plated || !rng.chance(0.55)) return c;
  const s = c.iconSize, gap = c.gap;
  const n1 = rng.chance(0.5) ? 1 : Math.ceil(n / 2), n2 = n - n1;
  const len = (k) => k * s + (k - 1) * gap;
  const o = c.slot;
  const g1 = c.orientation === 'column'
    ? rect(o.x, o.y + o.h - len(n1), s, len(n1))
    : rect(o.x + (o.x + o.w / 2 > plan.W / 2 ? o.w - len(n1) : 0), o.y, len(n1), s);
  const L = len(n2), cands = [];
  for (const a of bAreas.filter((x) => x.canHoldControls)) {
    const R = a.rect;
    if (a.side === 'top' || a.side === 'bottom') for (const f of [0, 0.5, 1]) cands.push({ r: rect(R.x + (R.w - L) * f, R.y + (R.h - s) / 2, L, s), o: 'row' });
    else for (const f of [0, 0.5, 1]) cands.push({ r: rect(R.x + (R.w - s) / 2, R.y + (R.h - L) * f, s, L), o: 'column' });
  }
  const F = plan.frame, m = plan.md * 0.025;
  for (const [cx, cy] of [[0, 1], [1, 1], [0, 0], [1, 0]]) cands.push({ r: rect(cx ? F.x + F.w - m - L : F.x + m, cy ? F.y + F.h - m - s : F.y + m, L, s), o: 'row' });
  const under1 = underColours(c.layer === 'frame' ? plan.decor : borderArt, g1, c.layer === 'frame' ? plan.palette.background : borderColour);
  const far = (r) => Math.hypot(r.x + r.w / 2 - (g1.x + g1.w / 2), r.y + r.h / 2 - (g1.y + g1.h / 2)) > plan.md * 0.3;
  const clear = (r) => r.x > g1.x + g1.w + s || g1.x > r.x + r.w + s || r.y > g1.y + g1.h + s || g1.y > r.y + r.h + s;
  for (const t of rng.shuffle(cands)) {
    if (!far(t.r) || !clear(t.r) || !slotFree(plan, t.r, zones, plan.md * 0.006)) continue;
    const layer = inFrame(plan, t.r) ? 'frame' : 'border';
    const unders = underColours(layer === 'frame' ? plan.decor : borderArt, t.r, layer === 'frame' ? plan.palette.background : borderColour);
    if (!unders.every((u) => under1.includes(u))) continue;
    return { ...c, slot: g1, backdrops: [...new Set([...under1, ...unders].map(hexOf))], split: [{ slot: g1, orientation: c.orientation, from: 0, count: n1 }, { slot: t.r, orientation: t.o, from: n1, count: n2 }] };
  }
  return c;
}

function platedControls(c) {
  const { pickHex: chip, ...rest } = c;
  const glyph = ['#111111', '#f6f4ef'].sort((a, b) => contrastRatio(hexToRgb(chip), hexToRgb(b)) - contrastRatio(hexToRgb(chip), hexToRgb(a)))[0];
  const k = r2(contrastRatio(hexToRgb(chip), hexToRgb(glyph)));
  return { ...rest, iconStyle: 'cutout', colour: chip, colourId: null, bg: glyph, bgId: null, plated: true, contrast: k, dimmedContrast: r2(dimmedContrast(glyph, chip)) };
}

/** Every distinct topmost colour at the centre and four inset corners of a rect. */
function underColours(layer, r, fallback) {
  const out = new Set();
  for (const [fx, fy] of [[0.5, 0.5], [0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]]) {
    out.add(underColour(layer, rect(r.x + r.w * fx, r.y + r.h * fy, 0, 0), fallback));
  }
  return [...out];
}

/** Topmost shape colour under a rect centre. */
function underColour(layer, r, fallback) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  let col = fallback, z = -Infinity;
  for (const d of layer) {
    const inside = d.shape.type === 'circle' ? Math.hypot(cx - d.shape.cx, cy - d.shape.cy) <= d.shape.r : pointInPolygon([cx, cy], d.shape.points);
    if (inside && d.z >= z) { col = d.colour; z = d.z; }
  }
  return col;
}

const pointInRect = (R, x, y) => x >= R.x && x <= R.x + R.w && y >= R.y && y <= R.y + R.h;
const inFrame = (plan, r) => r.x >= plan.frame.x && r.y >= plan.frame.y && r.x + r.w <= plan.frame.x + plan.frame.w && r.y + r.h <= plan.frame.y + plan.frame.h;

/** A UI slot is free if inside the poster, not straddling the frame edge, outside the corridor, clear of protected zones. */
function slotFree(plan, r, zones, inflate) {
  if (r.x < 0 || r.y < 0 || r.x + r.w > plan.W || r.y + r.h > plan.H) return false;
  const F = plan.frame;
  const overlapsFrame = r.x < F.x + F.w && F.x < r.x + r.w && r.y < F.y + F.h && F.y < r.y + r.h;
  if (overlapsFrame && !inFrame(plan, r)) return false;
  if (inFrame(plan, r)) {
    const R = plan.route;
    if (r.x < R.x + R.w && R.x < r.x + r.w) return false;
    // UI in the frame must not sit on solid geometry (it would hide collisions).
    const poly = rectPoly(r);
    if (plan.decor.some((d) => d.collision === 'solid' && d.role !== 'field' && overlapArea(poly, geomPoly(d.shape)) > 1)) return false;
  }
  const poly = rectPoly(rect(r.x - inflate, r.y - inflate, r.w + 2 * inflate, r.h + 2 * inflate));
  return !zones.protected.some((z) => overlapArea(poly, z.poly) > 1e-3);
}

/** Fraction of corridor rows (inside the frame) keeping ≥60% of their width free. */
function routeClearance(occ, route, F) {
  const i0 = Math.floor(route.x / occ.cell), i1 = Math.ceil((route.x + route.w) / occ.cell);
  const j0 = Math.floor(F.y / occ.cell), j1 = Math.min(occ.ny, Math.ceil((F.y + F.h) / occ.cell));
  let okRows = 0;
  for (let j = j0; j < j1; j++) {
    let run = 0, best = 0;
    for (let i = i0; i < i1 && i < occ.nx; i++) {
      run = occ.blocked[j * occ.nx + i] ? 0 : run + 1;
      best = Math.max(best, run);
    }
    if (best * occ.cell >= route.w * 0.6) okRows++;
  }
  return r2(okRows / Math.max(1, j1 - j0));
}

function stripPrivate(b) {
  const out = {};
  for (const k of Object.keys(b)) if (!k.startsWith('_')) out[k] = b[k];
  out.contrast = b._contrast;
  return out;
}
