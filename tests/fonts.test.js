// @ts-check
// Glyph coverage on the real Fontsource woff2 subsets, plus registry/measurement checks.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fontFaces, faceFor } from '../scripts/measure-fonts.js';
import { FONTS, CSS_IMPORTS, fontsFor, fontForText, measureText, getFont, charClass, styleFonts } from '../src/text/fonts.js';
import { LANGS, uiStrings, UI_KEYS, colourCodeText } from '../src/text/i18n.js';
import { availableFormats, formatLevelNumber } from '../src/text/numerals.js';
import { copyLibrary } from '../src/text/copy.js';
import VOCAB from '../src/data/vocabulary.json';
import STYLES from '../src/data/styles.json';

const COLOURS_PATH = fileURLToPath(new URL('../src/data/colours.json', import.meta.url));
const STYLE_IDS = STYLES.families.map((f) => f.id);
const LATIN_LANGS = ['en', 'fr', 'es'];

/** Strings a language can put on a poster. */
function stringsFor(lang) {
  /** @type {Set<string>} */
  const out = new Set();
  const add = (s) => {
    const clean = String(s).replace(/\{[^}]*\}/g, ' ');
    out.add(clean);
    if (LATIN_LANGS.includes(lang)) out.add(clean.toUpperCase());
  };
  const walk = (x, key) => {
    if (typeof x === 'string') { if (!['f', 'd', 'form', 'after', 'm', 'req', 'tags', 'lang', '_format', 'v'].includes(key)) add(x); }
    else if (Array.isArray(x)) x.forEach((y) => walk(y, key));
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k !== 'tags') walk(v, k);
  };
  walk(copyLibrary(lang), '');
  const ui = uiStrings(lang);
  for (const k of UI_KEYS) add(ui[k]);
  if (lang === 'en') for (const g of Object.values(VOCAB.groups)) for (const w of g.words) add(w.word);
  else for (const list of Object.values(VOCAB.byLang[lang] || {})) for (const [w] of list) add(w);
  for (let n = 1; n <= 200; n++) for (const f of availableFormats(n, lang)) add(formatLevelNumber(n, f, lang));
  return out;
}

function colourStrings(lang) {
  const data = JSON.parse(readFileSync(COLOURS_PATH, 'utf8'));
  const list = Array.isArray(data) ? data : data.colours;
  const out = new Set();
  for (const c of list) {
    out.add(c.name[lang]);
    if (LATIN_LANGS.includes(lang)) out.add(c.name[lang].toUpperCase());
    for (const mode of ['hex', 'rgb', 'cmyk']) out.add(colourCodeText(c, mode));
  }
  return out;
}

/** fontId → set of characters it must render, under the assignment rules. */
function requiredChars(withColours) {
  /** @type {Map<string, Set<string>>} */
  const need = new Map();
  for (const lang of LANGS) {
    const strings = stringsFor(lang);
    if (withColours) for (const s of colourStrings(lang)) strings.add(s);
    for (const style of STYLE_IDS) {
      // every font fontsFor can return (with an rng it may pick any style font as primary or companion)
      const pool = [...new Set([...styleFonts(style), fontsFor(style, lang).primaryFontId])];
      const fonts = fontsFor(style, lang);
      for (const s of strings) {
        const ids = LATIN_LANGS.includes(lang) ? pool
          : fontForText(s, fonts, lang) === fonts.primaryFontId ? [fonts.primaryFontId] : styleFonts(style);
        for (const id of ids) {
          if (!need.has(id)) need.set(id, new Set());
          const set = /** @type {Set<string>} */ (need.get(id));
          for (const ch of s) if (!/\s/.test(ch)) set.add(ch);
        }
      }
    }
  }
  return need;
}

function missing(fontId, chars) {
  const font = getFont(fontId);
  const weights = [...new Set([font.weights.includes(400) ? 400 : font.weights[0], Math.max(...font.weights)])];
  const gaps = [];
  for (const w of weights) {
    const faces = fontFaces(fontId, w);
    for (const ch of chars) if (!faceFor(faces, /** @type {number} */ (ch.codePointAt(0)))) gaps.push(`${w}:${ch} U+${ch.codePointAt(0)?.toString(16).toUpperCase()}`);
  }
  return gaps;
}

describe('glyph coverage (fontkit on real woff2 subsets)', () => {
  const withColours = existsSync(COLOURS_PATH);
  const need = requiredChars(withColours);
  if (!withColours) it.skip('colour names: src/data/colours.json not found, skipped', () => {});
  for (const [fontId, chars] of need) {
    it(`${fontId} covers all ${chars.size} characters assigned to it`, () => {
      expect(missing(fontId, chars)).toEqual([]);
    });
  }
  it('every language has a primary font for every style family', () => {
    for (const lang of LANGS) for (const s of STYLE_IDS) expect(fontsFor(s, lang).primaryFontId).toBeTruthy();
  });
});

describe('font registry', () => {
  it('lists the 11 installed packages with measured metrics', () => {
    expect(FONTS.map((f) => f.id).sort()).toEqual(['archivo', 'bebas-neue', 'dm-serif-display', 'ibm-plex-mono', 'jost', 'noto-sans',
      'noto-sans-devanagari', 'noto-sans-jp', 'noto-sans-kr', 'oswald', 'space-grotesk']);
    for (const f of FONTS) {
      for (const k of ['avgAdvance', 'upperAvgAdvance', 'digitAdvance', 'capHeight', 'xHeight', 'ascent', 'descent']) {
        expect(f.metrics[k]).toBeGreaterThan(0);
      }
      expect(f.cssImports.length).toBeGreaterThan(0);
    }
    expect(CSS_IMPORTS.every((c) => /^@fontsource\/[a-z-]+\/\d{3}(-italic)?\.css$/.test(c))).toBe(true);
  });
  it('assigns script fonts for ja/ko/hi with a Latin companion', () => {
    expect(fontsFor('swiss', 'ja')).toEqual({ primaryFontId: 'noto-sans-jp', companionFontId: 'archivo' });
    expect(fontsFor('swiss', 'ko').primaryFontId).toBe('noto-sans-kr');
    expect(fontsFor('swiss', 'hi').primaryFontId).toBe('noto-sans-devanagari');
    expect(fontForText('#FA8072', fontsFor('swiss', 'ja'), 'ja')).toBe('archivo');
    expect(fontForText('目標の色', fontsFor('swiss', 'ja'), 'ja')).toBe('noto-sans-jp');
  });
  it('measures with class advances, weight and letter-spacing', () => {
    const a = measureText('MMMM', 'jost', 100);
    const b = measureText('iiii', 'jost', 100);
    expect(a.width).toBeGreaterThan(b.width);
    expect(measureText('Poster', 'jost', 100, { weight: 900 }).width).toBeGreaterThan(measureText('Poster', 'jost', 100, { weight: 300 }).width);
    expect(measureText('Poster', 'jost', 100, { letterSpacing: 0.1 }).width).toBeCloseTo(measureText('Poster', 'jost', 100).width + 60, 5);
    expect(measureText('ab', 'jost', 50, { upper: true }).width).toBeCloseTo(measureText('AB', 'jost', 50).width, 6);
    expect(measureText('a\nb', 'jost', 10, { lineHeight: 1 }).height).toBe(20);
    expect(charClass('色')).toBe('cjk');
    expect(measureText('色色', 'noto-sans-jp', 10).width).toBeCloseTo(20, 1);
  });
});
