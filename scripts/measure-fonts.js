// @ts-check
// Measures the installed Fontsource fonts with fontkit and writes src/data/fonts.json.
// Usage: node scripts/measure-fonts.js
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as fontkit from 'fontkit';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FS_DIR = join(ROOT, 'node_modules', '@fontsource');

/** Fonts in the registry: package id → scripts it is used for. */
export const FONT_PACKAGES = [
  { id: 'jost', role: 'latin' }, { id: 'archivo', role: 'latin' }, { id: 'space-grotesk', role: 'latin' },
  { id: 'dm-serif-display', role: 'latin' }, { id: 'bebas-neue', role: 'latin' }, { id: 'ibm-plex-mono', role: 'latin' },
  { id: 'oswald', role: 'latin' }, { id: 'noto-sans', role: 'latin' }, { id: 'noto-sans-jp', role: 'ja' },
  { id: 'noto-sans-kr', role: 'ko' }, { id: 'noto-sans-devanagari', role: 'hi' },
];

/** Character classes measured for measureText (sample strings; widths averaged per codepoint). */
export const CLASS_SAMPLES = {
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lower: 'abcdefghijklmnopqrstuvwxyz',
  digit: '0123456789',
  space: ' ',
  punctNarrow: '.,:;\'’!|()[]/-',
  punctWide: '—–#%&@?*+=',
  latinExt: 'éèêàâçôûîïëüöäñáíóúÉÀÇ',
  kana: 'あいうえおかきくけこさしすせそたちつてとなにぬねのアイウエオカキクケコサシスセソ',
  cjk: '色線形面点円角下上道図形背景目標混通抜回転移動左右',
  hangul: '색선면점원각아래위길도형배경목표섞기통과회전이동좌우',
  devanagari: 'रंगरेखाआकृतिगेंदनीचेरास्तापृष्ठभूमिलक्ष्यमिलाएँघुमाएँखिसकाएँ',
};

/** Parse a Fontsource weight CSS into [{file, ranges:[[lo,hi]...], style, weight}]. @param {string} css @param {string} dir */
export function parseFontFaces(css, dir) {
  const out = [];
  for (const block of css.split('@font-face').slice(1)) {
    const src = /url\(\.\/files\/([^)]+\.woff2)\)/.exec(block);
    if (!src) continue;
    const ur = /unicode-range:\s*([^;]+);/.exec(block);
    const style = /font-style:\s*(\w+)/.exec(block)?.[1] || 'normal';
    const weight = Number(/font-weight:\s*(\d+)/.exec(block)?.[1] || 400);
    const ranges = ur ? ur[1].split(',').map((r) => {
      const [a, b] = r.trim().replace(/^U\+/i, '').split('-');
      return [parseInt(a, 16), parseInt(b || a, 16)];
    }) : [[0, 0x10ffff]];
    out.push({ file: join(dir, 'files', src[1]), ranges, style, weight });
  }
  return out;
}

/** @param {string} pkg @param {number} weight @param {string} [style] */
export function fontFaces(pkg, weight, style = 'normal') {
  const dir = join(FS_DIR, pkg);
  const css = readFileSync(join(dir, style === 'italic' ? `${weight}-italic.css` : `${weight}.css`), 'utf8');
  return parseFontFaces(css, dir).filter((f) => f.style === style);
}

const fontCache = new Map();
/** @param {string} file */
export function openFont(file) {
  if (!fontCache.has(file)) fontCache.set(file, fontkit.openSync(file));
  return fontCache.get(file);
}

/** Face whose unicode-range includes cp and whose cmap has the glyph (browser fallback order). */
export function faceFor(faces, cp) {
  for (const f of faces) {
    if (!f.ranges.some(([a, b]) => cp >= a && cp <= b)) continue;
    const font = openFont(f.file);
    if (font.hasGlyphForCodePoint(cp)) return { face: f, font };
  }
  return null;
}

/** Advance (em) of a string, shaping each run in the face that covers it. Returns null if any char is missing. */
export function advanceEm(faces, text) {
  let total = 0;
  let run = '', runFont = null;
  const flush = () => {
    if (run) total += runFont.layout(run).advanceWidth / runFont.unitsPerEm;
    run = '';
  };
  for (const ch of text) {
    const hit = faceFor(faces, /** @type {number} */ (ch.codePointAt(0)));
    if (!hit) return null;
    if (hit.font !== runFont) { flush(); runFont = hit.font; }
    run += ch;
  }
  flush();
  return total;
}

const round = (x) => Math.round(x * 10000) / 10000;

/** Measure one package. */
function measurePackage(pkg) {
  const meta = JSON.parse(readFileSync(join(FS_DIR, pkg.id, 'metadata.json'), 'utf8'));
  const weights = meta.weights;
  const measure = weights.filter((w) => [300, 400, 500, 700, 900].includes(w));
  if (!measure.length) measure.push(weights[0]);
  /** @type {Record<string, any>} */
  const metricsByWeight = {};
  let base = null;
  for (const w of measure) {
    const faces = fontFaces(pkg.id, w);
    /** @type {Record<string, number>} */
    const classes = {};
    for (const [cls, sample] of Object.entries(CLASS_SAMPLES)) {
      const em = advanceEm(faces, sample);
      if (em != null) classes[cls] = round(em / [...sample].length);
    }
    const latin = faceFor(faces, 0x41) || faceFor(faces, 0x0915) || faceFor(faces, 0x3042);
    const f = latin.font;
    const upm = f.unitsPerEm;
    metricsByWeight[w] = {
      avgAdvance: classes.lower, upperAvgAdvance: classes.upper, digitAdvance: classes.digit, classes,
    };
    if (w === 400 || !base) {
      base = {
        capHeight: round(f.capHeight / upm), xHeight: round(f.xHeight / upm),
        ascent: round(f.ascent / upm), descent: round(-f.descent / upm), unitsPerEm: upm,
      };
    }
  }
  const refW = metricsByWeight[400] ? 400 : measure[0];
  const ref = metricsByWeight[refW];
  return {
    id: pkg.id, family: meta.family, weights, styles: meta.styles, role: pkg.role,
    subsets: meta.subsets.filter((s) => !/^\[?\d/.test(s)),
    variable: !!meta.variable, license: meta.license?.type || 'OFL-1.1',
    cssImports: weights.map((w) => `@fontsource/${pkg.id}/${w}.css`)
      .concat(meta.styles.includes('italic') ? weights.map((w) => `@fontsource/${pkg.id}/${w}-italic.css`) : []),
    metrics: {
      avgAdvance: ref.avgAdvance, upperAvgAdvance: ref.upperAvgAdvance, digitAdvance: ref.digitAdvance,
      ...base, referenceWeight: refW, classes: ref.classes,
    },
    byWeight: metricsByWeight,
  };
}

function main() {
  const fonts = FONT_PACKAGES.map(measurePackage);
  const out = {
    version: 1,
    generatedBy: 'scripts/measure-fonts.js (fontkit, real Fontsource woff2 files)',
    units: 'em (advance / unitsPerEm); class values are mean advance per codepoint of CLASS_SAMPLES',
    fonts,
  };
  writeFileSync(join(ROOT, 'src', 'data', 'fonts.json'), JSON.stringify(out, null, 1) + '\n');
  for (const f of fonts) console.log(f.id, JSON.stringify(f.metrics.classes));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
