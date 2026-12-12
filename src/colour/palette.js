// @ts-check
// Palette & harmony engine: strategy-driven palettes built around required gameplay colours,
// perceptual evaluation (ΔE2000 / WCAG), proportion-aware scoring, and constructive recipe search.
// see docs/COLOUR_SYSTEM.md § Palettes
import { allColours, getColour, deltaEIds, hasColour } from './colourIndex.js';
import { contrastRatio, hueDistance } from './colourMath.js';
import { mixIds, resolveColour, canonicalIds, recipeKey, BLANK_ID } from './mixing.js';

/** Colours at least this far apart (ΔE2000) count as "highly distinct" for the 50% rule. */
export const HIGHLY_DISTINCT_DELTA_E = 25;
/** Minimum ΔE2000 between any two active (gameplay-visible) colours. */
export const MIN_PAIR_DELTA_E = 12;
/** Minimum ΔE2000 between the background and any active colour. */
export const MIN_BACKGROUND_DELTA_E = 12;
/** WCAG thresholds for ink on background. */
export const MIN_TEXT_CONTRAST = 4.5;
export const MIN_LARGE_TEXT_CONTRAST = 3;

/** @typedef {import('./colourIndex.js').ColourRecord} ColourRecord */
/** @typedef {import('../core/rng.js').Rng} Rng */

/**
 * @typedef {Object} PaletteSpec
 * @property {string} strategy            primary strategy id ("a+b" when mixed)
 * @property {string[]} strategies
 * @property {string} background
 * @property {string} ink                 text/structure colour on the background
 * @property {string} paper               light ground for panels/knockouts
 * @property {string} paperInk            text colour on paper
 * @property {string[]} active            active geometry colours, 2..5
 * @property {string|null} accent
 * @property {string|null} target
 * @property {Record<string, 'target'|'ingredient'|'decoy'|'structure'|'decor'|'background'|'paper'|'accent'>} roles
 * @property {{anchorHue:number, attempts:number, evaluation:any, score:number}} report
 */

const gauss = (x, mu, sd) => Math.exp(-(((x - mu) / sd) ** 2) / 2);
const has = (rec, tag) => rec.tags.includes(tag);
const isNeutral = (rec) => rec.hueFamily === 'neutral';
const L = (rec) => rec.oklch[0];
const C = (rec) => rec.oklch[1];
const H = (rec) => rec.oklch[2];

/**
 * @typedef {Object} Strategy
 * @property {string} id
 * @property {(rec: ColourRecord, anchor: number, anchorRec: ColourRecord|null) => number} fit   0..1
 * @property {(active: ColourRecord[]) => boolean} [requires]
 * @property {{light:number, dark:number, colour:number}} bg
 * @property {number} accentChance
 * @property {boolean} [heavyDominanceOk]
 * @property {(rec: ColourRecord) => number} [anchorWeight]
 */

const chromaticFit = (rec, fn) => (isNeutral(rec) ? 0.35 : fn(H(rec)));

/** @type {Record<string, Strategy>} */
export const STRATEGIES = {
  complementary: {
    id: 'complementary',
    fit: (r, a) => chromaticFit(r, (h) => Math.max(gauss(hueDistance(h, a), 0, 28), gauss(hueDistance(h, a), 180, 28))),
    requires: (act) => hasHueSpread(act, 120),
    bg: { light: 5, dark: 2, colour: 1.5 },
    accentChance: 0.4,
  },
  analogous: {
    id: 'analogous',
    fit: (r, a) => chromaticFit(r, (h) => gauss(hueDistance(h, a), 0, 38)),
    bg: { light: 4, dark: 3, colour: 1 },
    accentChance: 0.6,
  },
  monochromatic: {
    id: 'monochromatic',
    fit: (r, a) => chromaticFit(r, (h) => gauss(hueDistance(h, a), 0, 16)),
    requires: (act) => lightnessRange(act) >= 0.25,
    bg: { light: 5, dark: 2, colour: 0.5 },
    accentChance: 0.5,
  },
  'split-complementary': {
    id: 'split-complementary',
    fit: (r, a) => chromaticFit(r, (h) =>
      Math.max(gauss(hueDistance(h, a), 0, 22), gauss(hueDistance(h, a + 150), 0, 20), gauss(hueDistance(h, a + 210), 0, 20))),
    requires: (act) => hasHueSpread(act, 100),
    bg: { light: 5, dark: 2, colour: 1 },
    accentChance: 0.3,
  },
  triadic: {
    id: 'triadic',
    fit: (r, a) => chromaticFit(r, (h) =>
      Math.max(gauss(hueDistance(h, a), 0, 22), gauss(hueDistance(h, a + 120), 0, 22), gauss(hueDistance(h, a + 240), 0, 22))),
    requires: (act) => hasHueSpread(act, 90),
    bg: { light: 5, dark: 2, colour: 1 },
    accentChance: 0.2,
  },
  'warm-cool': {
    id: 'warm-cool',
    fit: (r) => (isNeutral(r) ? 0.3 : 0.6 + 0.4 * Math.min(1, C(r) / 0.15)),
    requires: (act) => act.some((r) => r.temperature === 'warm') && act.some((r) => r.temperature === 'cool'),
    bg: { light: 5, dark: 2, colour: 0.5 },
    accentChance: 0.3,
  },
  'muted-vivid': {
    id: 'muted-vivid',
    fit: (r) => (C(r) >= 0.15 ? 1 : C(r) < 0.09 ? 0.9 : 0.35),
    requires: (act) => act.some((r) => C(r) >= 0.15) && act.some((r) => C(r) < 0.09),
    bg: { light: 4, dark: 2, colour: 1 },
    accentChance: 0.3,
  },
  earthy: {
    id: 'earthy',
    fit: (r) => (has(r, 'earthy') ? 1 : has(r, 'dusty') || has(r, 'muted') ? 0.6 : isNeutral(r) ? 0.5 : 0.12),
    anchorWeight: (r) => (has(r, 'earthy') ? 1 : 0.05),
    bg: { light: 5, dark: 2, colour: 1.5 },
    accentChance: 0.5,
  },
  pastel: {
    id: 'pastel',
    fit: (r) => (has(r, 'pastel') ? 1 : has(r, 'light') ? 0.55 : L(r) < 0.45 ? 0.3 : 0.12),
    anchorWeight: (r) => (has(r, 'pastel') ? 1 : 0.05),
    bg: { light: 3, dark: 3, colour: 0.5 },
    accentChance: 0.6,
  },
  industrial: {
    id: 'industrial',
    fit: (r) => (has(r, 'industrial') || has(r, 'metallic') ? 1 : isNeutral(r) ? 0.85
      : C(r) >= 0.15 && (H(r) < 110 || H(r) > 345) ? 0.7 : 0.15),
    requires: (act) => act.filter((r) => C(r) >= 0.12).length <= 2 && act.some((r) => C(r) < 0.06 || has(r, 'industrial')),
    anchorWeight: (r) => (has(r, 'industrial') ? 1 : 0.05),
    bg: { light: 3, dark: 2, colour: 1 },
    accentChance: 0.5,
    heavyDominanceOk: true,
  },
  bauhaus: {
    id: 'bauhaus',
    fit: (r) => {
      if (isNeutral(r)) return L(r) < 0.25 || L(r) > 0.95 ? 0.7 : 0.3;
      const h = H(r);
      const primary = Math.max(gauss(hueDistance(h, 29), 0, 14), gauss(hueDistance(h, 100), 0, 14), gauss(hueDistance(h, 262), 0, 18));
      return primary * Math.min(1, C(r) / 0.14);
    },
    anchorWeight: (r) => (has(r, 'primary') || has(r, 'bauhaus') ? 1 : 0.1),
    bg: { light: 4, dark: 1.5, colour: 2 },
    accentChance: 0.25,
    heavyDominanceOk: true,
  },
  unexpected: {
    id: 'unexpected',
    fit: (r, a, ar) => chromaticFit(r, (h) => {
      const d = hueDistance(h, a);
      const hueOk = Math.max(gauss(d, 0, 12), gauss(d, 105, 22));
      const chromaOk = ar ? gauss(C(r) - C(ar), 0, 0.07) : 1;
      return hueOk * (0.4 + 0.6 * chromaOk);
    }),
    requires: (act) => hasHueSpread(act, 70),
    bg: { light: 3, dark: 2, colour: 2 },
    accentChance: 0.4,
  },
};

export const STRATEGY_IDS = Object.keys(STRATEGIES);

function hasHueSpread(act, minDeg) {
  const ch = act.filter((r) => !isNeutral(r));
  for (let i = 0; i < ch.length; i++)
    for (let j = i + 1; j < ch.length; j++) if (hueDistance(H(ch[i]), H(ch[j])) >= minDeg) return true;
  return false;
}

function lightnessRange(act) {
  if (!act.length) return 0;
  const ls = act.map(L);
  return Math.max(...ls) - Math.min(...ls);
}

/**
 * Fit of a colour under one or several strategies (geometric mean when mixed).
 * @param {string[]} strategies
 * @param {ColourRecord} rec
 * @param {number} anchorHue
 * @param {ColourRecord|null} anchorRec
 */
export function strategyFit(strategies, rec, anchorHue, anchorRec = null) {
  let p = 1;
  for (const s of strategies) p *= Math.max(1e-4, STRATEGIES[s].fit(rec, anchorHue, anchorRec));
  return p ** (1 / strategies.length);
}

/** Size of the largest subset of `ids` whose members are pairwise ≥ HIGHLY_DISTINCT_DELTA_E. */
export function largestDistinctSet(ids) {
  const n = ids.length;
  let best = n ? 1 : 0;
  for (let mask = 1; mask < 1 << n; mask++) {
    const sub = ids.filter((_, i) => mask & (1 << i));
    if (sub.length <= best) continue;
    let ok = true;
    for (let i = 0; ok && i < sub.length; i++)
      for (let j = i + 1; ok && j < sub.length; j++) if (deltaEIds(sub[i], sub[j]) < HIGHLY_DISTINCT_DELTA_E) ok = false;
    if (ok) best = sub.length;
  }
  return best;
}

const minPair = (ids) => {
  let m = Infinity;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) m = Math.min(m, deltaEIds(ids[i], ids[j]));
  return m;
};

const contrastIds = (a, b) => contrastRatio(getColour(a).rgb, getColour(b).rgb);

/**
 * Perceptual evaluation of a palette, optionally in poster proportions.
 * @param {PaletteSpec} spec
 * @param {Record<string, number>} [areaShares]  colour id → fraction of poster area
 */
export function evaluatePalette(spec, areaShares) {
  const issues = [];
  const warnings = [];
  const n = spec.active.length;
  if (n < 2 || n > 5) issues.push(`active colour count ${n} outside 2..5`);
  if (new Set(spec.active).size !== n) issues.push('duplicate active colour');
  const required = Math.ceil(n / 2);
  const distinctCount = largestDistinctSet(spec.active);
  if (distinctCount < required) issues.push(`only ${distinctCount} highly distinct colours, need ${required}`);
  const minPairDeltaE = n >= 2 ? minPair(spec.active) : Infinity;
  if (minPairDeltaE < MIN_PAIR_DELTA_E) issues.push(`active colours too similar (ΔE2000 ${minPairDeltaE.toFixed(1)})`);

  // Gameplay colours that are not active geometry (e.g. a target shown only as a swatch).
  const gameplay = Object.keys(spec.roles).filter((id) => ['target', 'ingredient', 'decoy'].includes(spec.roles[id]));
  const gameplayMinDeltaE = minPair(canonicalIds(gameplay));
  if (gameplay.length >= 2 && gameplayMinDeltaE < MIN_PAIR_DELTA_E)
    issues.push(`gameplay colours too similar (ΔE2000 ${gameplayMinDeltaE.toFixed(1)})`);

  const inkContrast = contrastIds(spec.ink, spec.background);
  if (inkContrast < MIN_TEXT_CONTRAST) issues.push(`ink/background contrast ${inkContrast.toFixed(2)} < ${MIN_TEXT_CONTRAST}`);
  const paperInkContrast = contrastIds(spec.paperInk, spec.paper);
  if (paperInkContrast < MIN_TEXT_CONTRAST) issues.push(`paper ink contrast ${paperInkContrast.toFixed(2)} < ${MIN_TEXT_CONTRAST}`);

  const bgDeltas = spec.active.map((id) => deltaEIds(id, spec.background));
  const minBackgroundDeltaE = Math.min(...bgDeltas);
  if (spec.active.includes(spec.background)) issues.push('background is also an active colour');
  else if (minBackgroundDeltaE < MIN_BACKGROUND_DELTA_E)
    issues.push(`active colour too close to background (ΔE2000 ${minBackgroundDeltaE.toFixed(1)})`);
  const lowContrastActive = spec.active.filter((id) => contrastIds(id, spec.background) < 1.15);
  if (lowContrastActive.length) warnings.push(`low luminance contrast vs background: ${lowContrastActive.join(', ')}`);

  if (spec.accent) {
    const accDelta = Math.min(...spec.active.map((id) => deltaEIds(id, /** @type {string} */ (spec.accent))));
    if (accDelta < MIN_PAIR_DELTA_E) issues.push(`accent too close to an active colour (ΔE2000 ${accDelta.toFixed(1)})`);
  }

  const recs = spec.active.map(getColour);
  const warm = recs.filter((r) => r.temperature === 'warm').length;
  const cool = recs.filter((r) => r.temperature === 'cool').length;
  const neutral = recs.length - warm - cool;
  const valueRange = lightnessRange(recs);
  if (n >= 3 && valueRange < 0.12) warnings.push(`flat value distribution (OKLab L range ${valueRange.toFixed(2)})`);

  let proportion = null;
  if (areaShares) proportion = evaluateProportions(spec, areaShares, warnings);

  return {
    ok: issues.length === 0,
    distinctCount, required, minPairDeltaE, gameplayMinDeltaE, inkContrast, paperInkContrast,
    inkLargeTextOk: inkContrast >= MIN_LARGE_TEXT_CONTRAST,
    minBackgroundDeltaE,
    warmCool: { warm, cool, neutral },
    valueRange,
    proportion,
    issues, warnings,
  };
}

function evaluateProportions(spec, areaShares, warnings) {
  const total = Object.values(areaShares).reduce((s, v) => s + Math.max(0, v), 0) || 1;
  const shares = Object.fromEntries(Object.entries(areaShares).map(([k, v]) => [k, Math.max(0, v) / total]));
  const ranked = Object.entries(shares).sort((a, b) => b[1] - a[1]);
  const [dominantId, dominantShare] = ranked[0] || [spec.background, 1];
  const strat = STRATEGIES[spec.strategies[0]];
  const ground = new Set([spec.background, spec.paper]);
  let weightedWeight = 0;
  for (const [id, s] of ranked) if (hasColour(id)) weightedWeight += s * getColour(id).weight;

  if (hasColour(dominantId) && !ground.has(dominantId)) {
    const rec = getColour(dominantId);
    if (rec.weight >= 0.55 && C(rec) >= 0.15 && dominantShare > 0.45 && !strat?.heavyDominanceOk)
      warnings.push(`heavy saturated ${dominantId} dominates ${(dominantShare * 100).toFixed(0)}% of the poster`);
  }
  if (spec.accent && (shares[spec.accent] || 0) > 0.12)
    warnings.push(`accent ${spec.accent} covers ${((shares[spec.accent] || 0) * 100).toFixed(0)}% (accents should stay small)`);
  for (const id of spec.active) {
    const role = spec.roles[id];
    if ((role === 'ingredient' || role === 'target') && (shares[id] || 0) < 0.004)
      warnings.push(`gameplay colour ${id} has too little area to read`);
  }
  if (weightedWeight > 0.62) warnings.push(`poster reads very heavy overall (area-weighted weight ${weightedWeight.toFixed(2)})`);
  if (weightedWeight < 0.08) warnings.push(`poster reads washed out (area-weighted weight ${weightedWeight.toFixed(2)})`);
  const secondary = ranked.find(([id]) => !ground.has(id));
  return {
    dominantId, dominantShare,
    secondaryId: secondary ? secondary[0] : null,
    secondaryShare: secondary ? secondary[1] : 0,
    weightedWeight,
  };
}

/**
 * Single number for ranking candidate palettes (higher is better; failing palettes score < 0).
 * @param {PaletteSpec} spec
 * @param {Record<string, number>} [areaShares]
 */
export function scorePalette(spec, areaShares) {
  const ev = evaluatePalette(spec, areaShares);
  const anchorHue = spec.report?.anchorHue ?? 0;
  const anchorRec = spec.active.length ? getColour(spec.active[0]) : null;
  const coherence = spec.active.reduce((s, id) => s + strategyFit(spec.strategies, getColour(id), anchorHue, anchorRec), 0) /
    Math.max(1, spec.active.length);
  const contrast = Math.min(1, 0.5 + (ev.inkContrast - MIN_TEXT_CONTRAST) / 10);
  const separation = Math.min(1, Math.max(0, (ev.minPairDeltaE - MIN_PAIR_DELTA_E) / 25));
  const value = Math.min(1, ev.valueRange / 0.4);
  const bgSep = Math.min(1, Math.max(0, (ev.minBackgroundDeltaE - MIN_BACKGROUND_DELTA_E) / 30));
  const distinctMargin = Math.min(1, ev.distinctCount / Math.max(1, ev.required) - 0.5);
  let s = 0.3 * coherence + 0.15 * contrast + 0.2 * separation + 0.15 * value + 0.1 * bgSep + 0.1 * distinctMargin;
  s -= 0.06 * ev.warnings.length;
  if (!ev.ok) s -= 1;
  return s;
}

/** Default pool for active geometry colours. */
const activePool = () => allColours().filter((r) => !has(r, 'paper') || L(r) < 0.9);

/**
 * Generate a palette honouring required gameplay colours. Returns null when no candidate satisfies both
 * the gameplay rules (distinguishability) and the visual rules (50% distinctness, legibility).
 * @param {Rng} rng
 * @param {{
 *   activeCount: number,
 *   strategy?: string|string[],
 *   requiredIds?: string[], targetId?: string|null, ingredientIds?: string[], decoyIds?: string[],
 *   targetInActive?: boolean, attempts?: number, areaShares?: Record<string, number>,
 *   background?: 'light'|'dark'|'colour', excludeIds?: string[]
 * }} opts
 * @returns {PaletteSpec|null}
 */
export function generatePalette(rng, opts) {
  const activeCount = opts.activeCount;
  if (!(activeCount >= 2 && activeCount <= 5)) throw new Error(`activeCount must be 2..5, got ${activeCount}`);
  const targetId = opts.targetId ?? null;
  const ingredientIds = opts.ingredientIds ?? [];
  const decoyIds = opts.decoyIds ?? [];
  const targetInActive = opts.targetInActive ?? true;
  const exclude = new Set(opts.excludeIds ?? []);
  const required = canonicalIds([
    ...(opts.requiredIds ?? []), ...ingredientIds, ...decoyIds, ...(targetId && targetInActive ? [targetId] : []),
  ]);
  for (const id of [...required, ...(targetId ? [targetId] : [])]) getColour(id);
  if (required.length > activeCount) return null;
  if (required.length >= 2 && minPair(required) < MIN_PAIR_DELTA_E) return null;
  const gameplay = canonicalIds([...ingredientIds, ...decoyIds, ...(targetId ? [targetId] : [])]);
  if (gameplay.length >= 2 && minPair(gameplay) < MIN_PAIR_DELTA_E) return null;

  const ctx = { targetId, ingredientIds, decoyIds, exclude, bgMode: opts.background };
  if (opts.strategy) {
    const list = Array.isArray(opts.strategy) ? opts.strategy : [opts.strategy];
    for (const s of list) if (!STRATEGIES[s]) throw new Error(`Unknown palette strategy: ${s}`);
    return searchPalettes(rng, list, activeCount, required, ctx, opts);
  }
  // No strategy requested: try up to three strategies the required colours fit, best-first by weight.
  const tried = new Set();
  for (let i = 0; i < 3; i++) {
    const s = chooseStrategy(rng.fork(`strategy${i}`), required, tried);
    if (!s) break;
    tried.add(s);
    const spec = searchPalettes(rng.fork(`search${i}`), [s], activeCount, required, ctx, opts);
    if (spec) return spec;
  }
  return null;
}

function searchPalettes(rng, strategyList, activeCount, required, ctx, opts) {
  const attempts = opts.attempts ?? 18;
  /** @type {PaletteSpec|null} */
  let best = null;
  let bestScore = -Infinity;
  for (let a = 0; a < attempts; a++) {
    const spec = buildCandidate(rng.fork(a), strategyList, activeCount, required, ctx);
    if (!spec) continue;
    const ev = evaluatePalette(spec, opts.areaShares);
    if (!ev.ok) continue;
    const score = scorePalette(spec, opts.areaShares);
    if (score > bestScore) {
      bestScore = score;
      spec.report.evaluation = ev;
      spec.report.score = score;
      best = spec;
    }
  }
  if (best) best.report.attempts = attempts;
  return best;
}

/** Pick a strategy weighted by how well the required colours already fit it. */
export function chooseStrategy(rng, requiredIds = [], exclude = new Set()) {
  const recs = requiredIds.map(getColour);
  const chromatic = recs.filter((r) => !isNeutral(r));
  const anchor = chromatic.length ? H(chromatic[0]) : 0;
  const ids = STRATEGY_IDS.filter((s) => !exclude.has(s));
  if (!ids.length) return null;
  return rng.weighted(ids, (s) => {
    if (!recs.length) return 1;
    const fit = recs.reduce((acc, r) => acc * Math.max(0.05, STRATEGIES[s].fit(r, anchor, chromatic[0] || null)), 1) ** (1 / recs.length);
    return 0.15 + fit;
  });
}

function buildCandidate(rng, strategies, activeCount, required, ctx) {
  const strat = STRATEGIES[strategies[0]];
  const reqRecs = required.map(getColour);
  const chromaticReq = reqRecs.filter((r) => !isNeutral(r));
  /** @type {ColourRecord} */
  let anchorRec;
  if (chromaticReq.length) anchorRec = rng.pick(chromaticReq);
  else {
    const pool = activePool().filter((r) => !isNeutral(r) && !ctx.exclude.has(r.id));
    anchorRec = rng.weighted(pool, (r) => (strat.anchorWeight ? strat.anchorWeight(r) : 1));
  }
  const anchorHue = H(anchorRec);
  const active = required.slice();
  if (!chromaticReq.length && !active.includes(anchorRec.id) && active.length < activeCount &&
      active.every((id) => deltaEIds(id, anchorRec.id) >= MIN_PAIR_DELTA_E)) active.push(anchorRec.id);

  while (active.length < activeCount) {
    const cands = [];
    for (const r of activePool()) {
      if (active.includes(r.id) || ctx.exclude.has(r.id)) continue;
      let minD = Infinity;
      for (const id of active) minD = Math.min(minD, deltaEIds(id, r.id));
      if (minD < MIN_PAIR_DELTA_E) continue;
      const fit = strategyFit(strategies, r, anchorHue, anchorRec);
      const distinctBonus = minD >= HIGHLY_DISTINCT_DELTA_E ? 1 : 0.55;
      cands.push({ r, w: fit * fit * distinctBonus });
    }
    if (!cands.length) return null;
    cands.sort((x, y) => y.w - x.w || (x.r.id < y.r.id ? -1 : 1));
    active.push(rng.weighted(cands.slice(0, 14), (c) => c.w).r.id);
  }
  const activeRecs = active.map(getColour);
  for (const s of strategies) {
    const req = STRATEGIES[s].requires;
    if (req && !req(activeRecs)) return null;
  }

  const bgMode = ctx.bgMode ?? rng.weighted(['light', 'dark', 'colour'], (m) => strat.bg[m]);
  const background = pickBackground(rng, bgMode, active, strategies, anchorHue, anchorRec, ctx.exclude);
  if (!background) return null;
  const ink = pickInk(rng, background, active, strategies, anchorHue, anchorRec);
  if (!ink) return null;
  const bgRec = getColour(background);
  const paper = L(bgRec) >= 0.88 && C(bgRec) <= 0.07 ? background : pickPaper(rng, active, background);
  if (!paper) return null;
  const paperInk = paper === background ? ink : pickInk(rng, paper, active, strategies, anchorHue, anchorRec);
  if (!paperInk) return null;

  let accent = null;
  if (rng.chance(strat.accentChance)) {
    const used = new Set([...active, background, ink, paper, paperInk]);
    const cands = allColours().filter((r) => !used.has(r.id) && !ctx.exclude.has(r.id) && C(r) >= 0.12 &&
      active.every((id) => deltaEIds(id, r.id) >= 15) && deltaEIds(background, r.id) >= 20);
    if (cands.length) {
      accent = rng.weighted(cands, (r) => 0.1 + strategyFit(strategies, r, anchorHue, anchorRec) +
        gauss(hueDistance(H(r), anchorHue), 180, 35)).id;
    }
  }

  /** @type {PaletteSpec['roles']} */
  const roles = {};
  for (const id of active) roles[id] = 'decor';
  for (const id of ctx.decoyIds) roles[id] = 'decoy';
  for (const id of ctx.ingredientIds) roles[id] = 'ingredient';
  if (ctx.targetId) roles[ctx.targetId] = 'target';
  roles[background] = roles[background] ?? 'background';
  if (!roles[paper]) roles[paper] = 'paper';
  if (!roles[ink]) roles[ink] = 'structure';
  if (accent) roles[accent] = 'accent';

  return {
    strategy: strategies.join('+'),
    strategies: strategies.slice(),
    background, ink, paper, paperInk,
    active, accent, target: ctx.targetId,
    roles,
    report: { anchorHue, attempts: 0, evaluation: null, score: 0 },
  };
}

function pickBackground(rng, mode, active, strategies, anchorHue, anchorRec, exclude) {
  const ok = (r) => !active.includes(r.id) && !exclude.has(r.id) &&
    active.every((id) => deltaEIds(id, r.id) >= MIN_BACKGROUND_DELTA_E + 3);
  let cands;
  if (mode === 'light') cands = allColours().filter((r) => ok(r) && L(r) >= 0.88 && C(r) <= 0.07);
  else if (mode === 'dark') cands = allColours().filter((r) => ok(r) && L(r) <= 0.34 && C(r) <= 0.12);
  else cands = allColours().filter((r) => ok(r) && C(r) >= 0.07 && L(r) > 0.3 && active.every((id) => deltaEIds(id, r.id) >= 20));
  if (!cands.length && mode !== 'light') return pickBackground(rng, 'light', active, strategies, anchorHue, anchorRec, exclude);
  if (!cands.length) return null;
  const scored = cands.map((r) => {
    const sep = Math.min(...active.map((id) => deltaEIds(id, r.id)));
    const harmony = mode === 'colour' ? strategyFit(strategies, r, anchorHue, anchorRec) : 0.5 + 0.5 * (has(r, 'paper') ? 1 : 0.4);
    return { r, w: harmony * Math.min(1.5, sep / 30) };
  }).sort((a, b) => b.w - a.w || (a.r.id < b.r.id ? -1 : 1));
  return rng.weighted(scored.slice(0, 8), (c) => c.w).r.id;
}

function pickInk(rng, background, active, strategies, anchorHue, anchorRec) {
  const bg = getColour(background);
  const wantDark = L(bg) >= 0.6;
  const cands = allColours().filter((r) => r.id !== background &&
    (wantDark ? L(r) <= 0.45 : L(r) >= 0.85) && contrastIds(r.id, background) >= MIN_TEXT_CONTRAST + 0.5);
  if (!cands.length) {
    const fallback = ['black', 'ink-black', 'white', 'paper-white'].filter((id) => contrastIds(id, background) >= MIN_TEXT_CONTRAST);
    return fallback.length ? fallback.sort((a, b) => contrastIds(b, background) - contrastIds(a, background))[0] : null;
  }
  const scored = cands.map((r) => {
    const contrast = contrastIds(r.id, background);
    const harmony = strategyFit(strategies, r, anchorHue, anchorRec);
    const inkish = has(r, 'ink') || has(r, 'paper') ? 1 : 0.5;
    const reuse = active.includes(r.id) ? 0.3 : 0;
    return { r, w: (contrast / 21) * 0.9 + harmony * 0.3 + inkish * 0.4 + reuse };
  }).sort((a, b) => b.w - a.w || (a.r.id < b.r.id ? -1 : 1));
  return rng.weighted(scored.slice(0, 6), (c) => c.w * c.w).r.id;
}

function pickPaper(rng, active, background) {
  const cands = allColours().filter((r) => r.id !== background && L(r) >= 0.9 && C(r) <= 0.06 &&
    active.every((id) => deltaEIds(id, r.id) >= MIN_BACKGROUND_DELTA_E));
  if (!cands.length) return null;
  return rng.weighted(cands, (r) => (has(r, 'paper') ? 2 : 1) * (1 + deltaEIds(background, r.id) / 50)).id;
}

/**
 * @typedef {Object} RecipeCandidate
 * @property {string} targetId
 * @property {string[]} mix
 * @property {string[]} difference
 * @property {string} key
 * @property {number} snapDeltaE
 * @property {number} minIngredientDeltaE  ΔE2000 between target and its closest ingredient
 */

/** Default ingredient pool: recognisable chromatic colours; no papers, inks or greys. */
export function defaultIngredientPool() {
  return allColours().filter((r) => !has(r, 'paper') && !has(r, 'ink') && !isNeutral(r) && r.id !== BLANK_ID).map((r) => r.id);
}

/**
 * Constructive target selection: seeded sampling of ingredient sets whose resolved colour snaps to an
 * indexed colour distinct (ΔE2000 ≥ minDeltaE) from every ingredient, with every ingredient necessary
 * (no proper sub-recipe yields the same target).
 * @param {Rng} rng
 * @param {{ingredientCount: number, allowDifference?: boolean, pool?: string[], count?: number,
 *          minDeltaE?: number, maxSamples?: number, targetPool?: string[], requireDifference?: boolean}} opts
 * @returns {RecipeCandidate[]}
 */
export function recipeCandidates(rng, opts) {
  const k = opts.ingredientCount;
  if (!(k >= 1 && k <= 5)) throw new Error(`ingredientCount must be 1..5, got ${k}`);
  const pool = canonicalIds(opts.pool ?? defaultIngredientPool());
  const count = opts.count ?? 12;
  const minDeltaE = opts.minDeltaE ?? MIN_PAIR_DELTA_E;
  const maxSamples = opts.maxSamples ?? 400 + 120 * k;
  const allowDiff = !!opts.allowDifference;
  const targetPool = opts.targetPool ? new Set(opts.targetPool) : null;
  if (pool.length < k) return [];
  /** @type {RecipeCandidate[]} */
  const out = [];
  const seen = new Set();
  for (let s = 0; s < maxSamples && out.length < count; s++) {
    const picked = pickDistinctSample(rng, pool, k);
    if (!picked) continue;
    let difference = [];
    let mix = picked;
    const useDiff = allowDiff && (opts.requireDifference || rng.chance(0.35));
    if (useDiff) {
      const di = rng.int(0, k - 1);
      difference = [picked[di]];
      mix = picked.filter((_, i) => i !== di);
    }
    const key = recipeKey(mix, difference);
    if (seen.has(key)) continue;
    seen.add(key);
    const cand = checkRecipe(mix, difference, minDeltaE);
    if (!cand) continue;
    if (targetPool && !targetPool.has(cand.targetId)) continue;
    out.push(cand);
  }
  return out;
}

function pickDistinctSample(rng, pool, k) {
  const picked = [];
  for (let tries = 0; picked.length < k && tries < k * 12; tries++) {
    const id = rng.pick(pool);
    if (picked.includes(id)) continue;
    if (picked.some((p) => deltaEIds(p, id) < MIN_PAIR_DELTA_E)) continue;
    picked.push(id);
  }
  return picked.length === k ? canonicalIds(picked) : null;
}

/**
 * Validate one recipe: snapped result, distinct from each ingredient, every ingredient necessary.
 * @param {string[]} mix
 * @param {string[]} difference
 * @param {number} [minDeltaE]
 * @returns {RecipeCandidate|null}
 */
export function checkRecipe(mix, difference = [], minDeltaE = MIN_PAIR_DELTA_E) {
  const m = canonicalIds(mix);
  const d = canonicalIds(difference);
  const all = [...m, ...d];
  if (!all.length) return null;
  const r = resolveColour({ mix: m, difference: d });
  if (!r.colourId || r.colourId === BLANK_ID) return null;
  if (all.includes(r.colourId)) return null;
  let minIng = Infinity;
  for (const id of all) minIng = Math.min(minIng, deltaEIds(id, r.colourId));
  if (minIng < minDeltaE) return null;
  // Every ingredient must matter: dropping any one must not still produce the target.
  for (const id of all) {
    const sub = resolveColour({ mix: m.filter((x) => x !== id), difference: d.filter((x) => x !== id) });
    if ((m.length + d.length > 1) && sub.colourId === r.colourId) return null;
  }
  return {
    targetId: r.colourId, mix: m, difference: d, key: recipeKey(m, d),
    snapDeltaE: /** @type {number} */ (r.snapDeltaE), minIngredientDeltaE: minIng,
  };
}

/** Convenience: the snapped mix result of a set, or null. @param {string[]} ids */
export const mixTarget = (ids) => mixIds(ids).snappedId;
