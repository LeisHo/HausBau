// @ts-check
// THE mixing model, shared by the live game, the renderer's overlap regions and the validator.
// Mix = spectral Kubelka–Munk (spectral.js) of DISTINCT colours at equal factor.
// Difference = |a − b| per 8-bit sRGB channel, a compositing step applied after mixing.
// see docs/COLOUR_SYSTEM.md § Mixing model
import spectral from 'spectral.js';
import { getColour, nearestColour } from './colourIndex.js';
import { rgbToHex, clampByte, differenceRgb as diffRgb, rgbToLab, deltaE2000 } from './colourMath.js';

/** Results within this ΔE2000 of an indexed colour snap to it (become that colour exactly). */
export const SNAP_DELTA_E = 5;

/** Two recipe results closer than this ΔE2000 are reported as near-duplicates. */
export const DUPLICATE_RESULT_DELTA_E = 3;

/** Indexed id of the colour an uncoloured ball carries (the paper it is printed on). */
export const BLANK_ID = 'paper-white';
const blankRec = getColour(BLANK_ID);
/** @type {{id: string, rgb: [number, number, number], hex: string}} */
export const BLANK = Object.freeze({ id: BLANK_ID, rgb: blankRec.rgb, hex: blankRec.hex });

/** Distinct ids in canonical (code-unit sorted) order. @param {string[]} ids */
export function canonicalIds(ids) {
  return [...new Set(ids)].sort();
}

/** @type {Map<string, any>} */
const spectralColours = new Map();
function spectralColour(id) {
  let c = spectralColours.get(id);
  if (!c) {
    c = new spectral.Color(getColour(id).rgb.slice());
    spectralColours.set(id, c);
  }
  return c;
}

/** @type {Map<string, {rgb: [number,number,number], hex: string, snappedId: string|null, snapDeltaE: number|null}>} */
const mixCache = new Map();

/**
 * Mix the distinct colours in `ids` at equal concentration.
 * A+A+B == A+B; order is irrelevant; a single distinct colour returns itself exactly.
 * @param {string[]} ids
 */
export function mixIds(ids) {
  const set = canonicalIds(ids);
  if (set.length === 0) throw new Error('mixIds needs at least one colour id');
  const key = set.join('+');
  const hit = mixCache.get(key);
  if (hit) return hit;
  /** @type {[number,number,number]} */
  let rgb;
  if (set.length === 1) {
    rgb = /** @type {[number,number,number]} */ (getColour(set[0]).rgb.slice());
  } else {
    const mixed = spectral.mix(...set.map((id) => [spectralColour(id), 1]));
    const mapped = mixed.inGamut() ? mixed : mixed.toGamut({ method: 'map' });
    rgb = /** @type {[number,number,number]} */ (mapped.sRGB.map(clampByte));
  }
  const snap = set.length === 1 ? { id: set[0], deltaE: 0 } : nearestColour(rgb, { maxDeltaE: SNAP_DELTA_E });
  const out = Object.freeze({
    rgb: snap ? /** @type {[number,number,number]} */ (getColour(snap.id).rgb.slice()) : rgb,
    rawRgb: rgb,
    hex: snap ? getColour(snap.id).hex : rgbToHex(rgb),
    snappedId: snap ? snap.id : null,
    snapDeltaE: snap ? snap.deltaE : null,
  });
  mixCache.set(key, out);
  return out;
}

/**
 * Difference compositing (CSS/Photoshop "Difference"): |a − b| per 8-bit sRGB channel.
 * Not a mixing operation.
 * @param {number[]} a
 * @param {number[]} b
 * @returns {[number, number, number]}
 */
export function differenceRgb(a, b) {
  return diffRgb(a, b);
}

/** @type {Map<string, {rgb:[number,number,number], rawRgb:[number,number,number], hex:string, colourId:string|null, snapDeltaE:number|null}>} */
const resolveCache = new Map();

/**
 * Final colour of a ball/region that has collected `mix` gels and `difference` gels.
 * base = mix of distinct mix ids (BLANK if none); then difference with each distinct difference id
 * in canonical order; final result snapped to the index when ΔE2000 ≤ SNAP_DELTA_E.
 * @param {{mix?: string[], difference?: string[]}} recipe
 */
export function resolveColour({ mix = [], difference = [] }) {
  const m = canonicalIds(mix);
  const d = canonicalIds(difference);
  const key = `${m.join('+')}~${d.join('+')}`;
  const hit = resolveCache.get(key);
  if (hit) return hit;
  let out;
  if (d.length === 0) {
    if (m.length === 0) {
      out = { rgb: BLANK.rgb, rawRgb: BLANK.rgb, hex: BLANK.hex, colourId: BLANK_ID, snapDeltaE: 0 };
    } else {
      const r = mixIds(m);
      out = { rgb: r.rgb, rawRgb: r.rawRgb, hex: r.hex, colourId: r.snappedId, snapDeltaE: r.snapDeltaE };
    }
  } else {
    /** @type {number[]} */
    let rgb = m.length ? mixIds(m).rawRgb : BLANK.rgb;
    for (const id of d) rgb = differenceRgb(rgb, getColour(id).rgb);
    const raw = /** @type {[number,number,number]} */ (rgb.map(clampByte));
    const snap = nearestColour(raw, { maxDeltaE: SNAP_DELTA_E });
    out = {
      rgb: snap ? getColour(snap.id).rgb : raw,
      rawRgb: raw,
      hex: snap ? getColour(snap.id).hex : rgbToHex(raw),
      colourId: snap ? snap.id : null,
      snapDeltaE: snap ? snap.deltaE : null,
    };
  }
  const frozen = Object.freeze(out);
  resolveCache.set(key, frozen);
  return frozen;
}

/** Stable key for a recipe. @param {string[]} mix @param {string[]} difference */
export function recipeKey(mix, difference = []) {
  return `${canonicalIds(mix).join('+')}~${canonicalIds(difference).join('+')}`;
}

/**
 * @typedef {Object} Recipe
 * @property {string} key
 * @property {string[]} mix
 * @property {string[]} difference
 * @property {[number,number,number]} rgb
 * @property {string} hex
 * @property {string|null} colourId   snapped indexed colour, or null if nothing within SNAP_DELTA_E
 * @property {number|null} snapDeltaE
 * @property {string[]} sameResultAs  keys of other recipes with the same colourId or a raw result within DUPLICATE_RESULT_DELTA_E
 */

/**
 * Enumerate every non-empty distinct-colour recipe over `candidateIds` (2^n − 1 mix subsets; with
 * difference allowed each colour may be mix, difference or absent: 3^n − 1) and report results,
 * flagging duplicate/near-duplicate outcomes between different recipes.
 * @param {string[]} candidateIds
 * @param {{maxMix?: number, allowDifference?: boolean, maxDifference?: number, minSize?: number}} [opts]
 * @returns {Recipe[]}
 */
export function findRecipes(candidateIds, opts = {}) {
  const ids = canonicalIds(candidateIds);
  const maxMix = opts.maxMix ?? ids.length;
  const allowDiff = !!opts.allowDifference;
  const maxDiff = allowDiff ? opts.maxDifference ?? 1 : 0;
  const minSize = opts.minSize ?? 1;
  if (ids.length > 12) throw new Error('findRecipes: too many candidates (max 12)');
  /** @type {Recipe[]} */
  const out = [];
  const assign = new Array(ids.length).fill(0); // 0 absent, 1 mix, 2 difference
  const states = allowDiff ? 3 : 2;
  const total = states ** ids.length;
  for (let n = 1; n < total; n++) {
    let x = n;
    for (let i = 0; i < ids.length; i++) {
      assign[i] = x % states;
      x = Math.floor(x / states);
    }
    const mix = ids.filter((_, i) => assign[i] === 1);
    const difference = ids.filter((_, i) => assign[i] === 2);
    if (mix.length > maxMix || difference.length > maxDiff) continue;
    if (mix.length + difference.length < minSize) continue;
    const r = resolveColour({ mix, difference });
    out.push({
      key: recipeKey(mix, difference),
      mix, difference,
      rgb: r.rgb, hex: r.hex, colourId: r.colourId, snapDeltaE: r.snapDeltaE,
      sameResultAs: [],
    });
  }
  markDuplicates(out);
  return out;
}

/** Fill `sameResultAs` for recipes with identical snapped ids or near-identical raw results. */
function markDuplicates(recipes) {
  const labs = recipes.map((r) => rgbToLab(resolveColour(r).rawRgb));
  for (let i = 0; i < recipes.length; i++)
    for (let j = i + 1; j < recipes.length; j++) {
      const a = recipes[i], b = recipes[j];
      const same = (a.colourId !== null && a.colourId === b.colourId) ||
        deltaE2000(labs[i], labs[j]) < DUPLICATE_RESULT_DELTA_E;
      if (same) {
        a.sameResultAs.push(b.key);
        b.sameResultAs.push(a.key);
      }
    }
}

/**
 * Mixing table for a set of ids: every non-empty distinct subset → mix result. Used by tests and docs.
 * @param {string[]} ids
 * @returns {Record<string, {rgb:number[], hex:string, snappedId:string|null}>}
 */
export function mixingTable(ids) {
  const set = canonicalIds(ids);
  /** @type {Record<string, any>} */
  const table = {};
  for (let mask = 1; mask < 1 << set.length; mask++) {
    const subset = set.filter((_, i) => mask & (1 << i));
    const r = mixIds(subset);
    table[subset.join('+')] = { rgb: r.rgb, hex: r.hex, snappedId: r.snappedId };
  }
  return table;
}

/** Drop memoised results (tests / dev panel retuning). */
export function clearMixingCaches() {
  mixCache.clear();
  resolveCache.clear();
}
