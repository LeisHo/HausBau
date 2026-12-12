// @ts-check
// Poster style families: artistic identity per poster (data in src/data/styles.json).
import stylesData from '../data/styles.json' with { type: 'json' };

/**
 * @typedef {Object} StyleFamily
 * @property {string} id
 * @property {string} label
 * @property {number} weight
 * @property {string[]} structural   structural composition strategies (one is chosen)
 * @property {string[]} modifiers    modifier strategies (0-2 layered on top)
 * @property {string[]} fonts
 * @property {string[]} paletteStrategies
 * @property {string[]} decor
 * @property {[number, number]} decorDensity
 * @property {Record<string, number>} textures
 * @property {Record<string, number>} typeCase
 * @property {[number, number]} typeScale
 * @property {[number, number]} primaryWeight
 * @property {[number, number]} letterSpacing
 * @property {Record<string, number>} textRotation
 * @property {string[]} iconStyles
 * @property {string[]} ballStyles
 * @property {{ width: number, dash: number[]|null }} outline
 * @property {[number, number]} margin
 * @property {[number, number]} negativeSpace
 * @property {Record<string, number>} [borders]   border-kind weights (src/composition/border.js)
 */

/**
 * @typedef {Object} StyleSpec
 * @property {string} familyId
 * @property {string} fontId
 * @property {string|null} companionFontId
 * @property {string} texture            none|halftone|grain|misregister
 * @property {string} iconStyle
 * @property {string} ballStyle
 * @property {'upper'|'lower'|'mixed'} typeCase
 * @property {number} typeScale          primary/secondary size ratio
 * @property {number} primaryWeight
 * @property {number} letterSpacing      em, primary text
 * @property {Record<string, number>} textRotation
 * @property {string[]} structural
 * @property {string[]} modifiers
 * @property {string[]} paletteStrategies
 * @property {string[]} decor
 * @property {number} decorDensity       0..1
 * @property {number} margin             fraction of min(poster w,h)
 * @property {number} negativeSpace      target fraction of empty poster area
 * @property {{ width: number, dash: number[]|null }} outline
 * @property {Record<string, number>} borders
 */

/** @type {StyleFamily[]} */
export const STYLE_FAMILIES = /** @type {any} */ (stylesData).families;

/** @param {string} id */
export function getStyleFamily(id) {
  const f = STYLE_FAMILIES.find((s) => s.id === id);
  if (!f) throw new Error(`Unknown style family: ${id}`);
  return f;
}

/**
 * Weighted pick from a {key: weight} map.
 * @param {import('../core/rng.js').Rng} rng
 * @param {Record<string, number>} table
 */
export function pickWeighted(rng, table) {
  const keys = Object.keys(table).filter((k) => table[k] > 0);
  return rng.weighted(keys, (k) => table[k]);
}

/**
 * Choose a style for a poster, penalising families used in recent posters.
 * @param {import('../core/rng.js').Rng} rng
 * @param {{ recent?: string[], allow?: string[], fontsAvailable?: (fontId:string)=>boolean }} [opts]
 * @returns {StyleSpec}
 */
export function chooseStyle(rng, opts = {}) {
  const recent = opts.recent ?? [];
  const pool = STYLE_FAMILIES.filter((f) => !opts.allow || opts.allow.includes(f.id));
  const fam = rng.weighted(pool, (f) => {
    const idx = recent.indexOf(f.id);
    // Most recent poster's family is strongly avoided, older ones progressively less.
    const penalty = idx < 0 ? 1 : idx === 0 ? 0.08 : idx === 1 ? 0.35 : idx < 4 ? 0.7 : 1;
    return f.weight * penalty;
  });
  return styleSpecFromFamily(rng, fam, opts);
}

/**
 * @param {import('../core/rng.js').Rng} rng
 * @param {StyleFamily} fam
 * @param {{ fontsAvailable?: (fontId:string)=>boolean }} [opts]
 * @returns {StyleSpec}
 */
export function styleSpecFromFamily(rng, fam, opts = {}) {
  const fonts = opts.fontsAvailable ? fam.fonts.filter(opts.fontsAvailable) : fam.fonts;
  const fontId = rng.pick(fonts.length ? fonts : fam.fonts);
  return {
    familyId: fam.id,
    fontId,
    companionFontId: null,
    texture: pickWeighted(rng, fam.textures),
    iconStyle: rng.pick(fam.iconStyles),
    ballStyle: rng.pick(fam.ballStyles),
    typeCase: /** @type {any} */ (pickWeighted(rng, fam.typeCase)),
    typeScale: round(rng.float(fam.typeScale[0], fam.typeScale[1]), 3),
    primaryWeight: Math.round(rng.float(fam.primaryWeight[0], fam.primaryWeight[1]) / 100) * 100,
    letterSpacing: round(rng.float(fam.letterSpacing[0], fam.letterSpacing[1]), 3),
    textRotation: { ...fam.textRotation },
    structural: fam.structural.slice(),
    modifiers: fam.modifiers.slice(),
    paletteStrategies: fam.paletteStrategies.slice(),
    decor: fam.decor.slice(),
    decorDensity: round(rng.float(fam.decorDensity[0], fam.decorDensity[1]), 3),
    margin: round(rng.float(fam.margin[0], fam.margin[1]), 4),
    negativeSpace: round(rng.float(fam.negativeSpace[0], fam.negativeSpace[1]), 3),
    outline: { width: fam.outline.width, dash: fam.outline.dash ? fam.outline.dash.slice() : null },
    borders: { ...(fam.borders || {}) },
  };
}

/** @param {number} v @param {number} d */
function round(v, d) {
  const m = 10 ** d;
  return Math.round(v * m) / m;
}
