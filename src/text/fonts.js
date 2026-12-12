// @ts-check
// Font registry (measured metrics), per-language font assignment and text measurement. No DOM.
import FONT_DATA from '../data/fonts.json';
import STYLES from '../data/styles.json';

/**
 * @typedef {Object} FontEntry
 * @property {string} id
 * @property {string} family
 * @property {number[]} weights
 * @property {string[]} styles
 * @property {string[]} scripts
 * @property {string[]} cssImports
 * @property {{avgAdvance:number, upperAvgAdvance:number, digitAdvance:number, capHeight:number, xHeight:number,
 *   ascent:number, descent:number, classes: Record<string, number>}} metrics
 * @property {Record<string, {classes: Record<string, number>}>} byWeight
 */

const SUBSET_SCRIPTS = { latin: 'latin', 'latin-ext': 'latin', devanagari: 'devanagari', japanese: 'japanese', korean: 'korean' };

/** @type {FontEntry[]} */
export const FONTS = Object.freeze(FONT_DATA.fonts.map((f) => Object.freeze({
  id: f.id, family: f.family, weights: f.weights, styles: f.styles,
  scripts: [...new Set(f.subsets.map((s) => SUBSET_SCRIPTS[s]).filter(Boolean))],
  cssImports: f.cssImports, metrics: f.metrics, byWeight: f.byWeight,
})));
const BY_ID = new Map(FONTS.map((f) => [f.id, f]));

/** Every Fontsource CSS file for the registry (normal + italic, all weights). */
export const CSS_IMPORTS = Object.freeze(FONTS.flatMap((f) => f.cssImports));
/** Alias read by src/main.js. */
export const cssImports = CSS_IMPORTS;

/** @param {string} id @returns {FontEntry} */
export function getFont(id) {
  const f = BY_ID.get(id);
  if (!f) throw new Error(`fonts: unknown font ${id}`);
  return f;
}

/** Script needed by each language; Latin-script languages need latin-ext for accents. */
export const LANG_SCRIPT = Object.freeze({ en: 'latin', fr: 'latin', es: 'latin', ja: 'japanese', ko: 'korean', hi: 'devanagari' });
/** Dedicated primary font per non-Latin language. */
export const SCRIPT_FONT = Object.freeze({ ja: 'noto-sans-jp', ko: 'noto-sans-kr', hi: 'noto-sans-devanagari' });
const LATIN_FALLBACK = 'noto-sans';
const DEFAULT_STYLE_FONTS = ['archivo', 'jost'];

/** Style family → ordered Latin font ids (from styles.json). @param {string} styleFamilyId */
export function styleFonts(styleFamilyId) {
  const fam = STYLES.families.find((f) => f.id === styleFamilyId);
  const ids = (fam ? fam.fonts : DEFAULT_STYLE_FONTS).filter((id) => BY_ID.has(id));
  return ids.length ? ids : DEFAULT_STYLE_FONTS;
}

/** @param {string} fontId @param {string} lang */
export function fontSupportsLang(fontId, lang) {
  const f = BY_ID.get(fontId);
  return !!f && f.scripts.includes(LANG_SCRIPT[lang] || 'latin');
}

/**
 * Font assignment. Latin languages: the style's first font that supports the language is primary, the next
 * distinct style font is the companion. ja/ko/hi: the Noto font for that script is primary; the style's first
 * Latin font is the companion, used only for all-Latin strings (codes, roman/binary/morse/arabic numerals).
 * Pass rng to vary the primary among the style's fonts.
 * @param {string} styleFamilyId
 * @param {string} lang
 * @param {{ rng?: import('../core/rng.js').Rng }} [opts]
 * @returns {{ primaryFontId: string, companionFontId: string|null }}
 */
export function fontsFor(styleFamilyId, lang, opts = {}) {
  const latin = styleFonts(styleFamilyId);
  const ok = latin.filter((id) => fontSupportsLang(id, lang === 'ja' || lang === 'ko' || lang === 'hi' ? 'en' : lang));
  const pool = ok.length ? ok : [LATIN_FALLBACK];
  const first = opts.rng ? opts.rng.pick(pool) : pool[0];
  if (SCRIPT_FONT[lang]) return { primaryFontId: SCRIPT_FONT[lang], companionFontId: first };
  if (!fontSupportsLang(first, lang)) return { primaryFontId: LATIN_FALLBACK, companionFontId: null };
  const companion = pool.find((id) => id !== first) || null;
  return { primaryFontId: first, companionFontId: companion };
}

/** True when every character is Latin script, general punctuation, NBSP or the numero sign. @param {string} text */
const isLatinOnly = (text) => [...text].every((ch) => {
  const cp = /** @type {number} */ (ch.codePointAt(0));
  return cp <= 0x24f || (cp >= 0x2000 && cp <= 0x206f) || cp === 0x2116;
});

/** Font for a specific string: the companion for all-Latin strings in ja/ko/hi, otherwise the primary. */
export function fontForText(text, fonts, lang) {
  const nonLatinLang = lang ? !!SCRIPT_FONT[lang] : !!(fonts.primaryFontId && Object.values(SCRIPT_FONT).includes(fonts.primaryFontId));
  if (nonLatinLang && fonts.companionFontId && isLatinOnly(text)) return fonts.companionFontId;
  return fonts.primaryFontId;
}

// ---- measurement ----------------------------------------------------------------------------------

const NARROW = new Set('.,:;\'’!|()[]/-'.split(''));
const WIDE = new Set('—–#%&@?*+='.split(''));

/** Character class used for width estimation. @param {string} ch */
export function charClass(ch) {
  const cp = /** @type {number} */ (ch.codePointAt(0));
  if (ch === ' ' || ch === ' ') return 'space';
  if (cp >= 0x41 && cp <= 0x5a) return 'upper';
  if (cp >= 0x61 && cp <= 0x7a) return 'lower';
  if (cp >= 0x30 && cp <= 0x39) return 'digit';
  if (NARROW.has(ch)) return 'punctNarrow';
  if (WIDE.has(ch)) return 'punctWide';
  if (cp >= 0xc0 && cp <= 0x24f) return 'latinExt';
  if (cp >= 0x0900 && cp <= 0x097f) return 'devanagari';
  if (cp >= 0x3040 && cp <= 0x30ff) return 'kana';
  if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf)) return 'cjk';
  if (cp >= 0xac00 && cp <= 0xd7a3) return 'hangul';
  if ((cp >= 0x3000 && cp <= 0x303f) || (cp >= 0xff00 && cp <= 0xffef)) return 'fullwidth';
  if (cp === 0x00b7 || cp === 0x2022) return 'punctNarrow';
  return 'other';
}

/** Class advances (em) for a weight: interpolated between measured weights, clamped to the measured range. */
function classesAt(font, weight) {
  const ws = Object.keys(font.byWeight).map(Number).sort((a, b) => a - b);
  if (weight <= ws[0]) return font.byWeight[ws[0]].classes;
  if (weight >= ws[ws.length - 1]) return font.byWeight[ws[ws.length - 1]].classes;
  let i = 0;
  while (ws[i + 1] < weight) i++;
  const [a, b] = [ws[i], ws[i + 1]];
  const t = (weight - a) / (b - a);
  const A = font.byWeight[a].classes, B = font.byWeight[b].classes;
  /** @type {Record<string, number>} */
  const out = {};
  for (const k of Object.keys(A)) out[k] = B[k] != null ? A[k] + (B[k] - A[k]) * t : A[k];
  return out;
}

/** @param {Record<string,number>} c @param {string} cls */
function advanceFor(c, cls) {
  if (c[cls] != null) return c[cls];
  switch (cls) {
    case 'fullwidth': return 1;
    case 'kana': case 'cjk': case 'hangul': return c.cjk ?? c.kana ?? c.hangul ?? 1;
    case 'latinExt': return c.lower;
    case 'devanagari': return c.lower * 0.8;
    default: return (c.lower + c.upper) / 2;
  }
}

/**
 * Estimated rendered size of text (no kerning), in the same units as size.
 * @param {string} text  may contain "\n"
 * @param {string} fontId
 * @param {number} size  font size (px)
 * @param {{ weight?: number, letterSpacing?: number, upper?: boolean, lineHeight?: number }} [opts]
 *   letterSpacing in em (CSS letter-spacing / font-size)
 * @returns {{ width: number, height: number, lines: number }}
 */
export function measureText(text, fontId, size, opts = {}) {
  const font = BY_ID.get(fontId) || /** @type {FontEntry} */ (BY_ID.get(LATIN_FALLBACK));
  const c = classesAt(font, opts.weight ?? 400);
  const lines = String(text).split('\n');
  let width = 0;
  for (const raw of lines) {
    const line = opts.upper ? raw.toUpperCase() : raw;
    let em = 0, n = 0;
    for (const ch of line) { em += advanceFor(c, charClass(ch)); n++; }
    em += (opts.letterSpacing ?? 0) * n;
    width = Math.max(width, em * size);
  }
  const lh = opts.lineHeight ?? 1.2;
  return { width, height: lines.length * size * lh, lines: lines.length };
}
