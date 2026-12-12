// @ts-check
// Languages, UI strings and colour-name / colour-code display.
import LANG_DATA from '../data/copy/languages.json';
import UI from '../data/copy/ui.json';

/** @typedef {"en"|"fr"|"es"|"ja"|"ko"|"hi"} Lang */

/** @type {readonly Lang[]} */
export const LANGS = Object.freeze(/** @type {Lang[]} */ (LANG_DATA.langs.slice()));
export const LANG_NAMES = Object.freeze({ ...LANG_DATA.names });
/** Script used by each language's own text. */
export const LANG_SCRIPTS = Object.freeze({ ...LANG_DATA.scripts });

/** @param {string} lang @returns {lang is Lang} */
export const isLang = (lang) => LANGS.includes(/** @type {Lang} */ (lang));

/**
 * Language weights for a level (see data/copy/languages.json bands).
 * @param {number} level 1-based
 * @returns {Record<string, number>}
 */
export function languageWeights(level) {
  const band = LANG_DATA.bands.find((b) => level >= b.fromLevel && (b.toLevel == null || level <= b.toLevel))
    || LANG_DATA.bands[LANG_DATA.bands.length - 1];
  return { ...band.weights };
}

/**
 * English-only for onboarding (levels 1-6), then an increasingly even mix of all six.
 * @param {import('../core/rng.js').Rng} rng
 * @param {number} level
 * @returns {Lang}
 */
export function chooseLanguage(rng, level) {
  const w = languageWeights(level);
  return rng.weighted(LANGS.filter((l) => (w[l] || 0) > 0), (l) => w[l]);
}

/**
 * Accessible names / labels for controls. `fmt(key, vars)` fills {n}-style placeholders.
 * @param {string} lang
 * @returns {Record<string,string> & {fmt:(key:string, vars?:Record<string,string|number>)=>string}}
 */
export function uiStrings(lang) {
  const table = /** @type {Record<string,string>} */ ({ ...UI.en, ...(UI[lang] || {}) });
  const fmt = (key, vars = {}) => (table[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
  return Object.assign(table, { fmt });
}

/** Keys every language must provide. */
export const UI_KEYS = Object.freeze(Object.keys(UI.en));

/**
 * @typedef {{ name: Record<string,string>, hex: string, rgb: number[], cmyk: number[] }} ColourLike
 * @typedef {(id:string) => ColourLike} GetColourFn
 */

/** @type {GetColourFn|null} */
let registeredGetColour = null;
/** Let the app register the colour index once, so callers can use the 3-arg contract form. @param {GetColourFn} fn */
export function registerColourSource(fn) { registeredGetColour = fn; }

/**
 * Exact code text for a colour record.
 * @param {ColourLike} rec @param {"rgb"|"hex"|"cmyk"} mode
 */
export function colourCodeText(rec, mode) {
  if (mode === 'hex') return rec.hex.toUpperCase();
  if (mode === 'rgb') return rec.rgb.join(', ');
  if (mode === 'cmyk') return rec.cmyk.join(', ');
  throw new Error(`colourCodeText: unknown mode ${mode}`);
}

/**
 * 80%: the colloquial name in `lang`; 20%: a code (RGB / HEX / CMYK, uniform), language-independent.
 * @param {import('../core/rng.js').Rng} rng
 * @param {string} colourId
 * @param {string} lang
 * @param {GetColourFn|Record<string,ColourLike>} [source] getColour function or id→record map; defaults to the registered source
 * @returns {{ mode: "name"|"rgb"|"hex"|"cmyk", text: string }}
 */
export function colourDisplay(rng, colourId, lang, source) {
  const src = source ?? registeredGetColour;
  if (!src) throw new Error('colourDisplay: no colour source (pass getColour or call registerColourSource)');
  const rec = typeof src === 'function' ? src(colourId) : src[colourId];
  if (!rec) throw new Error(`colourDisplay: unknown colour ${colourId}`);
  const cfg = LANG_DATA.colourDisplay;
  if (rng.next() < cfg.nameShare) {
    const text = rec.name[lang] || rec.name.en;
    return { mode: 'name', text };
  }
  const mode = /** @type {"rgb"|"hex"|"cmyk"} */ (rng.pick(cfg.codeModes));
  return { mode, text: colourCodeText(rec, mode) };
}
