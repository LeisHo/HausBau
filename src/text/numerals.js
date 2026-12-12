// @ts-check
// Level-number formatting in several numeral systems and languages.
import DATA from '../data/numerals.json';

/** @typedef {"arabic"|"words"|"roman"|"binary"|"morse"|"kanji"|"hangul"|"devanagari"|"fullwidth"} NumberFormat */
/** @typedef {"en"|"fr"|"es"|"ja"|"ko"|"hi"} Lang */

/** Standard five-symbol Morse digit codes, index = digit. */
export const MORSE_DIGITS = Object.freeze(DATA.morse.slice());

/** @type {NumberFormat[]} */
export const NUMBER_FORMATS = ['arabic', 'words', 'roman', 'binary', 'morse', 'kanji', 'hangul', 'devanagari', 'fullwidth'];

/** Formats that read the same in every language. */
export const LANGUAGE_INDEPENDENT_FORMATS = Object.freeze(['arabic', 'roman', 'binary', 'morse']);

const assertN = (n) => {
  if (!Number.isInteger(n) || n < 0) throw new Error(`numerals: expected a non-negative integer, got ${n}`);
};

/** @param {number} n */
export function toRoman(n) {
  assertN(n);
  if (n < 1 || n > DATA.romanMax) return String(n); // classical Roman has no zero and no standard form above 3999
  let out = '';
  for (const [v, s] of /** @type {[number,string][]} */ (DATA.roman)) {
    while (n >= v) { out += s; n -= v; }
  }
  return out;
}

/** @param {number} n */
export const toBinary = (n) => (assertN(n), n.toString(2));

/** Each digit encoded separately, separated by one space. @param {number} n */
export function toMorse(n) {
  assertN(n);
  return String(n).split('').map((d) => MORSE_DIGITS[Number(d)]).join(' ');
}

/** @param {number} n @param {string[]} digits */
const mapDigits = (n, digits) => String(n).split('').map((d) => digits[Number(d)]).join('');

/** @param {number} n */
function enWords(n) {
  const W = DATA.en;
  const below100 = (x) => (x < 20 ? W.ones[x] : W.tens[Math.floor(x / 10)] + (x % 10 ? '-' + W.ones[x % 10] : ''));
  const below1000 = (x) => {
    const h = Math.floor(x / 100), r = x % 100;
    const parts = [];
    if (h) parts.push(`${W.ones[h]} ${W.hundred}`);
    if (r || !h) parts.push(below100(r));
    return parts.join(' ');
  };
  if (n === 0) return W.ones[0];
  if (n >= 1e6) return String(n);
  const th = Math.floor(n / 1000), r = n % 1000;
  const parts = [];
  if (th) parts.push(`${below1000(th)} ${W.thousand}`);
  if (r) parts.push(below1000(r));
  return parts.join(' ');
}

/** @param {number} n */
function frWords(n) {
  const W = DATA.fr;
  /** @param {number} x @param {boolean} final */
  const below100 = (x, final) => {
    if (x < 20) return W.ones[x];
    let t = Math.floor(x / 10), u = x % 10;
    if (t === 7 || t === 9) { t -= 1; u += 10; } // 70-79 = 60+10..19, 90-99 = 80+10..19
    const base = t === 8 ? 'quatre-vingt' : W.tens[t];
    if (u === 0) return t === 8 ? (final ? 'quatre-vingts' : 'quatre-vingt') : base;
    if ((u === 1 || u === 11) && t !== 8) return `${base} et ${W.ones[u]}`;
    return `${base}-${W.ones[u]}`;
  };
  /** @param {number} x @param {boolean} final */
  const below1000 = (x, final) => {
    const h = Math.floor(x / 100), r = x % 100;
    const parts = [];
    if (h === 1) parts.push(W.hundred);
    else if (h > 1) parts.push(`${W.ones[h]} ${W.hundred}${r === 0 && final ? 's' : ''}`);
    if (r || !h) parts.push(below100(r, final));
    return parts.join(' ');
  };
  if (n >= 1e6) return String(n);
  const th = Math.floor(n / 1000), r = n % 1000;
  const parts = [];
  if (th === 1) parts.push(W.thousand);
  else if (th > 1) parts.push(`${below1000(th, false)} ${W.thousand}`);
  if (r || !th) parts.push(below1000(r, true));
  return parts.join(' ');
}

/** @param {number} n */
function esWords(n) {
  const W = DATA.es;
  /** @param {number} x @param {boolean} apocope "veintiún mil", "un mil" handled by caller */
  const below100 = (x, apocope) => {
    let s;
    if (x < 30) s = W.upTo29[x];
    else s = W.tens[Math.floor(x / 10)] + (x % 10 ? ' y ' + W.upTo29[x % 10] : '');
    if (apocope) s = s.replace(/veintiuno$/, 'veintiún').replace(/(^| )uno$/, '$1un');
    return s;
  };
  /** @param {number} x @param {boolean} apocope */
  const below1000 = (x, apocope) => {
    const h = Math.floor(x / 100), r = x % 100;
    if (x === 100) return W.hundredExact;
    const parts = [];
    if (h) parts.push(W.hundreds[h]);
    if (r || !h) parts.push(below100(r, apocope));
    return parts.join(' ');
  };
  if (n >= 1e6) return String(n);
  const th = Math.floor(n / 1000), r = n % 1000;
  const parts = [];
  if (th === 1) parts.push(W.thousand);
  else if (th > 1) parts.push(`${below1000(th, true)} ${W.thousand}`);
  if (r || !th) parts.push(below1000(r, false));
  return parts.join(' ');
}

/** @param {number} n */
function hiWords(n) {
  const W = DATA.hi;
  if (n <= 100) return W.upTo100[n];
  if (n >= 1e5) return String(n);
  const th = Math.floor(n / 1000), h = Math.floor((n % 1000) / 100), r = n % 100;
  const parts = [];
  if (th) parts.push(`${W.upTo100[th]} ${W.thousand}`);
  if (h) parts.push(`${W.upTo100[h]} ${W.hundred}`);
  if (r) parts.push(W.upTo100[r]);
  return parts.join(' ');
}

/**
 * East-Asian positional numerals (kanji / Sino-Korean hangul), grouped by 10^4.
 * @param {number} n @param {{digits:string[],units:string[],myriad:string[]}} T @param {boolean} omitOneBeforeMyriad
 */
function eastAsian(n, T, omitOneBeforeMyriad) {
  if (n === 0) return T.digits[0];
  if (n >= 1e12) return String(n);
  const groups = [];
  let x = n;
  while (x > 0) { groups.push(x % 10000); x = Math.floor(x / 10000); }
  let out = '';
  for (let g = groups.length - 1; g >= 0; g--) {
    const v = groups[g];
    if (!v) continue;
    let s = '';
    for (let p = 3; p >= 0; p--) {
      const d = Math.floor(v / 10 ** p) % 10;
      if (!d) continue;
      // 一 is dropped before 十/百/千 except 千 following a higher group (二万一千), per Japanese convention.
      const keepOne = p === 3 && out !== '' && !omitOneBeforeMyriad;
      s += (d === 1 && p > 0 && !keepOne ? '' : T.digits[d]) + T.units[p];
    }
    if (g > 0 && v === 1) s = omitOneBeforeMyriad ? '' : T.digits[1];
    out += s + T.myriad[g];
  }
  return out;
}

/**
 * Format a level number.
 * "words" in ja → kanji, in ko → hangul. Formats that cannot represent n fall back to arabic.
 * @param {number} n
 * @param {NumberFormat} format
 * @param {Lang} [lang]
 * @returns {string}
 */
export function formatLevelNumber(n, format, lang = 'en') {
  assertN(n);
  switch (format) {
    case 'arabic': return String(n);
    case 'roman': return toRoman(n);
    case 'binary': return toBinary(n);
    case 'morse': return toMorse(n);
    case 'kanji': return eastAsian(n, DATA.kanji, false);
    case 'hangul': return eastAsian(n, DATA.hangul, true);
    case 'devanagari': return mapDigits(n, DATA.devanagariDigits);
    case 'fullwidth': return mapDigits(n, DATA.fullwidthDigits);
    case 'words':
      switch (lang) {
        case 'en': return enWords(n);
        case 'fr': return frWords(n);
        case 'es': return esWords(n);
        case 'hi': return hiWords(n);
        case 'ja': return eastAsian(n, DATA.kanji, false);
        case 'ko': return eastAsian(n, DATA.hangul, true);
        default: return enWords(n);
      }
    default: throw new Error(`numerals: unknown format ${format}`);
  }
}

/** Visual length in Latin-character units (full-width glyphs count ~2). @param {string} s */
export function visualLength(s) {
  let len = 0;
  for (const ch of s) {
    const c = /** @type {number} */ (ch.codePointAt(0));
    len += (c >= 0x1100 && c <= 0x11ff) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xff00 && c <= 0xff60) ? 2 : 1;
  }
  return len;
}

/**
 * Formats usable for n in this language, after legibility limits (not maxChars).
 * @param {number} n @param {Lang} lang
 * @returns {NumberFormat[]}
 */
export function availableFormats(n, lang) {
  const C = DATA.cumbersome;
  /** @type {NumberFormat[]} */
  const out = ['arabic'];
  if (n >= 1 && n <= DATA.romanMax && toRoman(n).length <= C.romanMaxChars) out.push('roman');
  const wl = C.wordsMaxChars[lang];
  if (wl && n <= C.wordsMaxN && formatLevelNumber(n, 'words', lang).length <= wl) out.push('words');
  if (lang === 'ja' && formatLevelNumber(n, 'kanji').length <= C.kanjiMaxChars) out.push('kanji');
  if (lang === 'ja' || lang === 'ko') out.push('fullwidth');
  if (lang === 'ko' && formatLevelNumber(n, 'hangul').length <= C.hangulMaxChars) out.push('hangul');
  if (lang === 'hi' && String(n).length <= C.devanagariMaxDigits) out.push('devanagari');
  if (n.toString(2).length <= DATA.noveltyLimits.binaryMaxBits) out.push('binary');
  if (String(n).length <= DATA.noveltyLimits.morseMaxDigits) out.push('morse');
  return out;
}

/**
 * Pick a display format for a level number.
 * Binary and Morse each take ~5% of picks when they fit; the remaining ~90% follow per-language weights
 * over formats that are legible for n and fit maxChars (visual length).
 * @param {import('../core/rng.js').Rng} rng
 * @param {number} n
 * @param {Lang} lang
 * @param {{maxChars?: number}} [opts]
 * @returns {NumberFormat}
 */
export function chooseNumberFormat(rng, n, lang, opts = {}) {
  const maxChars = opts.maxChars ?? Infinity;
  const avail = availableFormats(n, lang);
  const fits = (f) => avail.includes(f) && visualLength(formatLevelNumber(n, f, lang)) <= maxChars;
  const roll = rng.next();
  const share = DATA.noveltyShare;
  if (roll < share.binary) { if (fits('binary')) return 'binary'; }
  else if (roll < share.binary + share.morse) { if (fits('morse')) return 'morse'; }
  const weights = DATA.weights[lang] || DATA.weights.en;
  const pool = /** @type {NumberFormat[]} */ (Object.keys(weights)).filter(fits);
  if (!pool.length) {
    // Nothing fits: take the visually shortest legible option.
    const all = /** @type {NumberFormat[]} */ (avail.filter((f) => f !== 'binary' && f !== 'morse'));
    all.sort((a, b) => visualLength(formatLevelNumber(n, a, lang)) - visualLength(formatLevelNumber(n, b, lang)));
    return all[0] || 'arabic';
  }
  return rng.weighted(pool, (f) => weights[f]);
}
