// @ts-check
// Read-only access to the curated colour index (src/data/colours.json, built by scripts/build-colours.js).
import data from '../data/colours.json' with { type: 'json' };
import { deltaE2000, rgbToLab } from './colourMath.js';

/**
 * @typedef {Object} ColourRecord
 * @property {string} id
 * @property {{en:string, fr:string, es:string, ja:string, ko:string, hi:string}} name
 * @property {string} hex
 * @property {[number,number,number]} rgb
 * @property {[number,number,number,number]} cmyk
 * @property {[number,number,number]} hsl
 * @property {[number,number,number]} hsv
 * @property {[number,number,number]} lab
 * @property {[number,number,number]} oklch
 * @property {string} hueFamily
 * @property {'warm'|'cool'|'neutral'} temperature
 * @property {string[]} tags
 * @property {number} weight
 * @property {number} luminance
 */

/** @type {ColourRecord[]} */
const COLOURS = /** @type {any} */ (data).colours;
/** @type {Map<string, ColourRecord>} */
const BY_ID = new Map(COLOURS.map((c) => [c.id, c]));
// Full-precision Lab, not the 2-dp stored values, so nearest-colour searches are exact.
/** @type {Map<string, number[]>} */
const LAB = new Map(COLOURS.map((c) => [c.id, rgbToLab(c.rgb)]));

export const INDEX_META = {
  count: COLOURS.length,
  cmykConversion: /** @type {any} */ (data).cmykConversion,
  nearDuplicateDeltaE2000: /** @type {any} */ (data).nearDuplicateDeltaE2000,
};

/** @param {string} id @returns {ColourRecord} */
export function getColour(id) {
  const c = BY_ID.get(id);
  if (!c) throw new Error(`Unknown colour id: ${id}`);
  return c;
}

/** @param {string} id */
export const hasColour = (id) => BY_ID.has(id);

/** @returns {ColourRecord[]} the shared array; treat as read-only */
export const allColours = () => COLOURS;

/** Full-precision CIELAB of an indexed colour. @param {string} id */
export function labOf(id) {
  const l = LAB.get(id);
  if (!l) throw new Error(`Unknown colour id: ${id}`);
  return l;
}

/** ΔE2000 between two indexed colours, memoised. */
const pairCache = new Map();
/** @param {string} a @param {string} b */
export function deltaEIds(a, b) {
  if (a === b) return 0;
  const key = a < b ? `${a}|${b}` : `${b}|${a}`;
  let d = pairCache.get(key);
  if (d === undefined) {
    d = deltaE2000(labOf(a), labOf(b));
    pairCache.set(key, d);
  }
  return d;
}

/**
 * Nearest indexed colour by ΔE2000.
 * @param {number[]} rgb 0-255
 * @param {{maxDeltaE?: number, among?: string[]}} [opts]
 * @returns {{id: string, deltaE: number} | null}
 */
export function nearestColour(rgb, opts = {}) {
  const lab = rgbToLab(rgb);
  const pool = opts.among ? opts.among : COLOURS.map((c) => c.id);
  let best = null;
  let bestD = Infinity;
  for (const id of pool) {
    const d = deltaE2000(lab, labOf(id));
    if (d < bestD || (d === bestD && best !== null && id < best)) {
      bestD = d;
      best = id;
    }
  }
  if (best === null) return null;
  if (opts.maxDeltaE !== undefined && bestD > opts.maxDeltaE) return null;
  return { id: best, deltaE: bestD };
}

/**
 * Colloquial name in a poster language (falls back to English).
 * @param {string} id
 * @param {string} lang en|fr|es|ja|ko|hi
 */
export function colourName(id, lang) {
  const c = getColour(id);
  return /** @type {any} */ (c.name)[lang] || c.name.en;
}

/**
 * Exact code strings for the indexed value (prompt §4.5 formats).
 * @param {string} id
 * @param {'hex'|'rgb'|'cmyk'} mode
 */
export function colourCode(id, mode) {
  const c = getColour(id);
  if (mode === 'hex') return c.hex;
  if (mode === 'rgb') return c.rgb.join(', ');
  return c.cmyk.join(', ');
}
