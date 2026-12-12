// @ts-check
// Builds src/data/colours.json from scripts/colour-source.js. Every derived field is computed here.
// Usage: node scripts/build-colours.js [--report]
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ALL_SOURCE } from './colour-source.js';
import {
  hexToRgb, rgbToHex, rgbToCmyk, rgbToHsl, rgbToHsv, rgbToLab, rgbToOklch,
  relativeLuminance, deltaE2000,
} from '../src/colour/colourMath.js';

export const LANGS = ['en', 'fr', 'es', 'ja', 'ko', 'hi'];

/** ΔE2000 below which two entries count as near-duplicates and fail the build unless allowed. */
export const NEAR_DUPLICATE_DELTA_E = 3;

/** Deliberately kept near-pairs: [idA, idB, reason]. */
export const ALLOWED_NEAR_PAIRS = [];

const r1 = (v) => Math.round(v * 10) / 10 + 0;
const r2 = (v) => Math.round(v * 100) / 100 + 0;
const r3 = (v) => Math.round(v * 1000) / 1000 + 0;
const r4 = (v) => Math.round(v * 10000) / 10000 + 0;

/**
 * OKLCH-based hue family. Hue anchors (OKLCH): red≈29°, orange≈55°, yellow≈110°, green≈142°,
 * cyan≈195°, blue≈264°, violet≈300°, magenta≈328°.
 * @param {number[]} oklch [L 0-1, C, h]
 */
export function hueFamilyOf(oklch) {
  const [L, C, h] = oklch;
  if (C < 0.03 || (L > 0.93 && C < 0.045)) return 'neutral';
  if (h >= 25 && h < 100 && (L < 0.6 || (C < 0.09 && L < 0.84))) return 'brown';
  if (h >= 345 || h < 40) return L >= 0.74 ? 'pink' : 'red';
  if (h < 75) return 'orange';
  if (h < 125) return L < 0.66 && h >= 95 ? 'green' : 'yellow';
  if (h < 178) return 'green';
  if (h < 218) return 'cyan';
  if (h < 278) return 'blue';
  if (h < 312) return 'violet';
  return L >= 0.74 ? 'pink' : 'magenta';
}

/** @param {string} family @param {number[]} oklch */
export function temperatureOf(family, oklch) {
  if (family === 'neutral') return 'neutral';
  const h = oklch[2];
  if (h >= 312 || h < 118) return 'warm';
  if (h >= 150 && h < 312) return 'cool';
  return h < 134 ? 'warm' : 'cool';
}

/** Visual weight 0..1: darker and more chromatic colours read heavier. */
export function weightOf(oklch) {
  const [L, C] = oklch;
  return Math.max(0, Math.min(1, (1 - L) * 0.8 + (C / 0.32) * 0.45));
}

/** Auto tags from measured lightness/chroma. */
export function autoTags(family, oklch) {
  const [L, C, h] = oklch;
  const t = [];
  if (family === 'neutral') t.push('neutral');
  if (L >= 0.86) t.push('light');
  if (L <= 0.36) t.push('dark');
  if (C >= 0.17) t.push('vivid');
  if (C >= 0.24 && L >= 0.55) t.push('electric');
  const pastel = L >= 0.82 && C >= 0.03 && C <= 0.13;
  if (pastel) t.push('pastel');
  if (!pastel && C >= 0.03 && C < 0.09) t.push('muted');
  if (!pastel && C >= 0.03 && C < 0.1 && L >= 0.45 && L <= 0.8) t.push('dusty');
  if (family === 'brown' || (h >= 40 && h < 118 && C >= 0.03 && C < 0.14 && L < 0.72)) t.push('earthy');
  if (L >= 0.9 && C <= 0.05) t.push('paper');
  if (L <= 0.32 && C <= 0.09) t.push('ink');
  return t;
}

/** Parse the pipe table. */
export function parseSource(text) {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((line) => {
      const parts = line.split('|');
      if (parts.length !== 9) throw new Error(`Bad source row (${parts.length} cols): ${line}`);
      const [id, hex, en, fr, es, ja, ko, hi, tags] = parts;
      return { id, hex: hex.toUpperCase(), name: { en, fr, es, ja, ko, hi }, curated: tags.split(/\s+/).filter(Boolean) };
    });
}

const SCRIPT_CHECK = {
  ja: /[぀-ヿ一-鿿]/,
  ko: /[가-힯]/,
  hi: /[ऀ-ॿ]/,
};

export function buildRecords(rows) {
  const problems = [];
  const ids = new Set();
  const names = Object.fromEntries(LANGS.map((l) => [l, new Map()]));
  const records = rows.map((row) => {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(row.id)) problems.push(`bad id ${row.id}`);
    if (ids.has(row.id)) problems.push(`duplicate id ${row.id}`);
    ids.add(row.id);
    if (!/^#[0-9A-F]{6}$/.test(row.hex)) problems.push(`bad hex ${row.id} ${row.hex}`);
    for (const l of LANGS) {
      const n = (row.name[l] || '').trim();
      if (!n) problems.push(`missing ${l} name for ${row.id}`);
      if (SCRIPT_CHECK[l] && !SCRIPT_CHECK[l].test(n)) problems.push(`${l} name for ${row.id} not in expected script: ${n}`);
      const key = n.toLocaleLowerCase();
      if (names[l].has(key)) problems.push(`duplicate ${l} name "${n}" for ${row.id} and ${names[l].get(key)}`);
      names[l].set(key, row.id);
    }
    const rgb = hexToRgb(row.hex);
    if (rgbToHex(rgb) !== row.hex) problems.push(`hex round-trip ${row.id}`);
    const lab = rgbToLab(rgb);
    const oklch = rgbToOklch(rgb);
    const hueFamily = hueFamilyOf(oklch);
    const tags = [...new Set([...autoTags(hueFamily, oklch), ...row.curated])].sort();
    return {
      id: row.id,
      name: row.name,
      hex: row.hex,
      rgb,
      cmyk: rgbToCmyk(rgb),
      hsl: rgbToHsl(rgb).map(r1),
      hsv: rgbToHsv(rgb).map(r1),
      lab: lab.map(r2),
      oklch: [r3(oklch[0]), r3(oklch[1]), r1(oklch[2])],
      hueFamily,
      temperature: temperatureOf(hueFamily, oklch),
      tags,
      weight: r3(weightOf(oklch)),
      luminance: r4(relativeLuminance(rgb)),
    };
  });
  return { records, problems };
}

/** All pairs with ΔE2000 below `limit`, ascending. */
export function nearPairs(records, limit) {
  const labs = records.map((r) => rgbToLab(r.rgb));
  const out = [];
  for (let i = 0; i < records.length; i++)
    for (let j = i + 1; j < records.length; j++) {
      const d = deltaE2000(labs[i], labs[j]);
      if (d < limit) out.push({ a: records[i].id, b: records[j].id, deltaE: r2(d) });
    }
  return out.sort((x, y) => x.deltaE - y.deltaE);
}

function main() {
  const report = process.argv.includes('--report');
  const { records, problems } = buildRecords(parseSource(ALL_SOURCE));
  const allowed = new Set(ALLOWED_NEAR_PAIRS.map(([a, b]) => [a, b].sort().join('|')));
  const dups = nearPairs(records, NEAR_DUPLICATE_DELTA_E).filter((p) => !allowed.has([p.a, p.b].sort().join('|')));
  for (const d of dups) problems.push(`near-duplicate ΔE2000 ${d.deltaE}: ${d.a} ~ ${d.b}`);
  if (report) {
    console.log('closest pairs (ΔE2000 < 6):');
    for (const p of nearPairs(records, 6)) console.log(`  ${p.deltaE}\t${p.a}\t${p.b}`);
    const fam = {};
    for (const r of records) fam[r.hueFamily] = (fam[r.hueFamily] || 0) + 1;
    console.log('families', fam);
    const tagCount = {};
    for (const r of records) for (const t of r.tags) tagCount[t] = (tagCount[t] || 0) + 1;
    console.log('tags', tagCount);
  }
  if (problems.length) {
    console.error(problems.join('\n'));
    console.error(`${problems.length} problem(s); colours.json NOT written.`);
    process.exit(1);
  }
  const out = {
    schema: 1,
    generatedBy: 'scripts/build-colours.js',
    cmykConversion: 'naive device-independent: K = 1 - max(R,G,B); C,M,Y = (1 - channel - K) / (1 - K); not an ICC print profile',
    labWhitePoint: 'D65',
    nearDuplicateDeltaE2000: NEAR_DUPLICATE_DELTA_E,
    allowedNearPairs: ALLOWED_NEAR_PAIRS,
    count: records.length,
    colours: records,
  };
  const dir = path.dirname(fileURLToPath(import.meta.url));
  writeFileSync(path.join(dir, '..', 'src', 'data', 'colours.json'), JSON.stringify(out, null, 1) + '\n');
  console.log(`wrote ${records.length} colours`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
