// @ts-check
// Fits poster text into areas: line breaking + largest size that fits. Measurement is injected (fonts.measureText).

/** @typedef {(text:string, fontId:string, size:number, o:{weight?:number, letterSpacing?:number, upper?:boolean}) => {width:number, height:number}} MeasureFn */

const WIDE = /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/;
/** Heuristic fallback until a real font metrics table is registered. @type {MeasureFn} */
export function approxMeasure(text, fontId, size, o = {}) {
  const narrow = /bebas|oswald|archivo-narrow|condensed/.test(fontId) ? 0.78 : 1;
  const wt = 1 + Math.max(0, ((o.weight ?? 400) - 400) / 2500);
  let w = 0;
  for (const ch of o.upper ? text.toUpperCase() : text) {
    if (WIDE.test(ch)) w += 1;
    else if (ch === ' ') w += 0.28;
    else if (/[iljI.,:;'!|]/.test(ch)) w += 0.3;
    else if (/[MWmw@]/.test(ch)) w += 0.85;
    else if (/[A-Z0-9]/.test(ch)) w += 0.64;
    else w += 0.54;
  }
  const n = Array.from(text).length;
  return { width: size * (w * narrow * wt + (o.letterSpacing ?? 0) * Math.max(0, n - 1)), height: size };
}

/** @type {MeasureFn} */
let measureText = approxMeasure;
/** Register the real text measurer (src/text/fonts.js measureText). @param {MeasureFn} fn */
export function setTextMeasure(fn) { measureText = fn; }

const NO_SPACE_LANGS = new Set(['ja']);

/**
 * Split text into break units: words (with spaces) or characters for scripts without spaces.
 * @param {string} text
 * @param {string} lang
 */
export function breakUnits(text, lang) {
  if (NO_SPACE_LANGS.has(lang) && !/\s/.test(text.trim())) return Array.from(text);
  return text.split(/\s+/).filter(Boolean);
}

/**
 * Greedy wrap of units into lines no wider than maxW.
 * @param {string[]} units
 * @param {string} joiner
 * @param {(s:string)=>number} widthOf
 * @param {number} maxW
 * @returns {string[]|null} null if a single unit is wider than maxW
 */
export function wrapUnits(units, joiner, widthOf, maxW) {
  const lines = [];
  let cur = '';
  for (const u of units) {
    const cand = cur ? cur + joiner + u : u;
    if (widthOf(cand) <= maxW) cur = cand;
    else {
      if (!cur) return null;
      if (widthOf(u) > maxW) return null;
      lines.push(cur);
      cur = u;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/**
 * @typedef {Object} FitOptions
 * @property {string} fontId
 * @property {string} lang
 * @property {number} weight
 * @property {number} letterSpacing   em
 * @property {boolean} upper
 * @property {number} lineHeight      multiple of size
 * @property {number} maxLines
 * @property {number} minSize
 * @property {number} maxSize
 * @property {boolean} [preferFewLines]  keep to 1 line if the size stays within 70% of the best multi-line size
 */

/**
 * @typedef {Object} FitResult
 * @property {number} size
 * @property {string[]} lines
 * @property {number} w     widest line
 * @property {number} h     total block height
 */

/**
 * Largest size (binary search) at which text wraps into area w×h within maxLines.
 * @param {string} text
 * @param {number} areaW
 * @param {number} areaH
 * @param {FitOptions} o
 * @returns {FitResult|null}
 */
export function fitText(text, areaW, areaH, o) {
  const units = breakUnits(text, o.lang);
  const joiner = NO_SPACE_LANGS.has(o.lang) && units.length === Array.from(text).length ? '' : ' ';
  const tryAt = (size, maxLines) => {
    const widthOf = (s) => measureText(s, o.fontId, size, { weight: o.weight, letterSpacing: o.letterSpacing, upper: o.upper }).width;
    const lines = wrapUnits(units, joiner, widthOf, areaW);
    if (!lines || lines.length > maxLines) return null;
    const lineH = measureText(lines[0], o.fontId, size, { weight: o.weight, letterSpacing: o.letterSpacing, upper: o.upper }).height;
    const h = lineH + (lines.length - 1) * size * o.lineHeight;
    if (h > areaH) return null;
    return { size, lines, w: Math.max(...lines.map(widthOf)), h };
  };
  const search = (maxLines) => {
    let lo = o.minSize, hi = Math.max(o.maxSize, o.minSize), best = null;
    if (!tryAt(lo, maxLines)) return null;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      const r = tryAt(mid, maxLines);
      if (r) { best = r; lo = mid; } else hi = mid;
    }
    return best ?? tryAt(o.minSize, maxLines);
  };
  const multi = search(o.maxLines);
  if (!multi) return null;
  if (o.preferFewLines && multi.lines.length > 1) {
    const single = search(1);
    if (single && single.size >= multi.size * 0.7) return roundFit(single);
  }
  return roundFit(multi);
}

/** @param {FitResult} f */
function roundFit(f) {
  return { size: Math.round(f.size * 100) / 100, lines: f.lines, w: Math.round(f.w * 100) / 100, h: Math.round(f.h * 100) / 100 };
}
