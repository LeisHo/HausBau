// @ts-check
// Rev04 poster copy: set library (short/long bands, 6 languages), fine-print assembly, primary/secondary
// text and palette names. Editorial furniture (headline, dates, small print) is optional decoration.
import EN from '../data/copy/en.json';
import FR from '../data/copy/fr.json';
import ES from '../data/copy/es.json';
import JA from '../data/copy/ja.json';
import KO from '../data/copy/ko.json';
import HI from '../data/copy/hi.json';
import SEN from '../data/copy/sets-en.json';
import SFR from '../data/copy/sets-fr.json';
import SES from '../data/copy/sets-es.json';
import SJA from '../data/copy/sets-ja.json';
import SKO from '../data/copy/sets-ko.json';
import SHI from '../data/copy/sets-hi.json';
import PAL from '../data/palette-names.json';
import { getColour } from '../colour/colourIndex.js';
import { visualLength } from './numerals.js';

/** @typedef {"en"|"fr"|"es"|"ja"|"ko"|"hi"} Lang */
/**
 * @typedef {Object} CopyEntry
 * @property {string} id         "<setId>:<index>"
 * @property {string} setId
 * @property {string} short
 * @property {string} long
 * @property {"any"|"mouse"|"touch"} device
 */
/** @typedef {{ mode: string, text: string }} Display */

const LIBS = /** @type {Record<Lang, any>} */ ({ en: EN, fr: FR, es: ES, ja: JA, ko: KO, hi: HI });
const SETS = /** @type {Record<Lang, any>} */ ({ en: SEN, fr: SFR, es: SES, ja: SJA, ko: SKO, hi: SHI });
const LATIN = new Set(['en', 'fr', 'es']);

/** Editorial library for a language (headline/dates/small print). @param {Lang} lang */
export const copyLibrary = (lang) => LIBS[lang];

/** Every set id and the minimum size the spec requires (section 7). */
export const SET_SIZES = Object.freeze({
  title: 15, objective: 15, pressStart: 10, resetPlay: 10, undo: 10, grid: 10, drag: 30, rotate: 30, mix: 30,
  sameCollide: 10, diffPass: 10, mixPath: 15, explicitMix: 15, palette: 15, platform: 10, live: 10,
});
export const SET_IDS = Object.freeze(/** @type {(keyof typeof SET_SIZES)[]} */ (Object.keys(SET_SIZES)));
const VOCAB_SETS = ['drag', 'rotate', 'mix'];

// ---- library ----------------------------------------------------------------------------------

/** @type {Map<string, Record<string, CopyEntry[]>>} */
const CACHE = new Map();
const DEVICE = { m: 'mouse', t: 'touch' };

/** Expand a language's sets (vocab verbs x frames) into entries. @param {Lang} lang @returns {Record<string, CopyEntry[]>} */
export function copySets(lang) {
  const hit = CACHE.get(lang);
  if (hit) return hit;
  const src = SETS[lang];
  /** @type {Record<string, CopyEntry[]>} */
  const out = {};
  for (const [setId, list] of Object.entries(src.sets)) {
    out[setId] = /** @type {any[]} */ (list).map((e, i) => ({
      id: `${setId}:${i}`, setId, short: e[0], long: e[1], device: DEVICE[e[2]] || 'any',
    }));
  }
  for (const setId of VOCAB_SETS) {
    const { verbs, frames } = src.vocab[setId];
    out[setId] = verbs.map((v, i) => {
      const f = frames[i % frames.length];
      return { id: `${setId}:${i}`, setId, short: f[0].replace('{V}', v), long: f[1].replace('{V}', v), device: 'any' };
    });
  }
  CACHE.set(lang, out);
  return out;
}

/** Key words for headline text, by key (drag/rotate/mix/palette/platform/live). @param {Lang} lang */
export const keyWords = (lang) => SETS[lang].words;

/** Every string a poster can show in a language (for font coverage), placeholders left in. @param {Lang} lang */
export function allCopyStrings(lang) {
  /** @type {string[]} */
  const out = [];
  for (const list of Object.values(copySets(lang))) for (const e of list) out.push(e.short, e.long);
  for (const list of Object.values(keyWords(lang))) out.push(.../** @type {string[]} */ (list));
  for (const n of Object.values(PAL.names)) out.push(n[lang]);
  const walk = (x) => { if (typeof x === 'string') out.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  walk(LIBS[lang].editorial);
  return out;
}

/** @returns {Record<string, {entries:number, short:number, long:number}>} per set counts, for a language */
export function libraryStats(lang) {
  const out = {};
  for (const [k, list] of Object.entries(copySets(lang))) out[k] = { entries: list.length, short: new Set(list.map((e) => e.short)).size, long: new Set(list.map((e) => e.long)).size };
  return out;
}

// ---- placeholders -------------------------------------------------------------------------------


/** Korean particle choice by final sound (batchim). @param {string} word @param {string} p */
export function koParticle(word, p) {
  const pairs = { 을: ['을', '를'], 를: ['을', '를'], 이: ['이', '가'], 가: ['이', '가'], 은: ['은', '는'], 는: ['은', '는'], 과: ['과', '와'], 와: ['과', '와'], 으로: ['으로', '로'], 로: ['으로', '로'] };
  const pair = pairs[p];
  if (!pair) return p;
  const s = word.replace(/[\s)\]"'’.,]+$/, '');
  const ch = s.slice(-1);
  const code = ch.charCodeAt(0);
  let jong = 0; // 0 none, 8 = ㄹ
  if (code >= 0xac00 && code <= 0xd7a3) jong = (code - 0xac00) % 28;
  else if (/\d/.test(ch)) jong = { 0: 21, 1: 8, 3: 16, 6: 1, 7: 8, 8: 8 }[ch] || 0;
  else if (/[lmnr]/i.test(ch)) jong = /[lr]/i.test(ch) ? 8 : 4;
  if (pair[0] === '으로') return jong && jong !== 8 ? '으로' : '로';
  return jong ? pair[0] : pair[1];
}


/**
 * Fill {colour}/{palette} (optionally with a Korean particle arg) and sentence-case Latin text.
 * @param {string} text @param {Lang} lang @param {{ colour?: string, palette?: string }} vals
 * @returns {string|null} null when a needed value is missing
 */
export function fillCopy(text, lang, vals) {
  let missing = false;
  let out = text.replace(/\{(colour|palette)(?::([^}]+))?\}/g, (_w, key, arg) => {
    const v = vals[key];
    if (v == null) { missing = true; return ''; }
    return arg && lang === 'ko' ? v + koParticle(v, arg) : v;
  });
  if (missing) return null;
  if (LATIN.has(lang)) out = out.charAt(0).toUpperCase() + out.slice(1);
  return out;
}

// ---- fine print (3.6, 5.1-5.3, 7) -----------------------------------------------------------------

/** Default line estimator: visual length over chars-per-line (CJK counts double). @param {string} text */
export const estimateLines = (text, charsPerLine = 44) => Math.max(1, Math.ceil(visualLength(text) / charsPerLine));

const RECENT_WEIGHT = 0.15;
const GRID_LEVELS = [3, 4, 5];
const ALIAS = { rotation: 'rotate', rotate: 'rotate', mixing: 'mix', mix: 'mix', mix3: 'mix', palette: 'palette', platform: 'platform', live: 'live', liveMovement: 'live', 'live-movement': 'live' };

/** Deterministic hash of the session seed. @param {string} s */
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Level on which the grid cue is guaranteed (one of 3-5, from the session seed): levels 1 and 2 already carry
 * four mandatory lines in a 4-line block, so the guaranteed grid cue sits where there is room. Levels 1-2 may
 * still show it by chance.
 * @param {string} sessionSeed
 */
export const gridCueLevel = (sessionSeed) => GRID_LEVELS[hash(`grid|${sessionSeed}`) % GRID_LEVELS.length];

/**
 * Sets available on a level (only copy for mechanics that exist there).
 * @param {number} level @param {string[]} [required] canonical mechanics required on the level
 */
export function availableSets(level, required = []) {
  if (level <= 0) return new Set(['objective', 'pressStart']);
  const s = new Set(['objective', 'drag', 'sameCollide']);
  if (level <= 5) for (const x of ['pressStart', 'resetPlay', 'grid']) s.add(x);
  if (level >= 2) s.add('diffPass');
  if (level >= 3) s.add('rotate');
  if (level >= 3 && level <= 5) s.add('undo');
  if (level >= 5) { s.add('mix'); s.add('explicitMix'); }
  if (level >= 5 && level <= 9) s.add('mixPath');
  if (level >= 20) s.add('palette');
  if (level >= 21) s.add('platform');
  if (level >= 26) s.add('live');
  for (const r of required) {
    if (r === 'rotate') s.add('rotate');
    if (r === 'mix') { s.add('mix'); s.add('explicitMix'); }
    if (r === 'palette') s.add('palette');
    if (r === 'platform') s.add('platform');
    if (r === 'live') { s.add('live'); }
  }
  return s;
}

/**
 * Mandatory set ids for a level, in priority/display order, plus per-set chance of optional appearance.
 * @param {number} level @param {() => boolean} coin 50/50 draw (level 9)
 * @returns {{ mandatory: string[], chance: Record<string, number> }}
 */
export function finePlan(level, coin) {
  const lvl = Math.max(0, Math.floor(level));
  if (lvl === 0) return { mandatory: ['objective', 'pressStart'], chance: {} };
  if (lvl === 1) return { mandatory: ['objective', 'drag', 'sameCollide', 'resetPlay'], chance: { pressStart: 0.6 } };
  if (lvl === 2) return { mandatory: ['drag', 'sameCollide', 'diffPass', 'resetPlay'], chance: { objective: 0.6, pressStart: 0.6 } };
  if (lvl <= 4) return { mandatory: ['rotate', 'undo'], chance: { pressStart: 0.6, drag: 0.6, objective: 0.35, resetPlay: 0.35, sameCollide: 0.25, diffPass: 0.25 } };
  if (lvl === 5) return { mandatory: ['explicitMix', 'mixPath', 'undo'], chance: { pressStart: 0.6, resetPlay: 0.3, drag: 0.3, objective: 0.3, diffPass: 0.2 } };
  if (lvl <= 8) return { mandatory: ['mixPath'], chance: { explicitMix: 0.6, mix: 0.35, drag: 0.4, objective: 0.3, sameCollide: 0.2, diffPass: 0.25 } };
  const base = { objective: 0.3, drag: 0.3, rotate: 0.25, mix: 0.25, explicitMix: 0.3, sameCollide: 0.2, diffPass: 0.2, palette: 0.3, platform: 0.1 };
  if (lvl === 9) return { mandatory: [coin() ? 'mixPath' : 'explicitMix'], chance: { ...base, rotate: 0.15 } };
  if (lvl === 20) return { mandatory: ['palette'], chance: { ...base, palette: 0 } };
  if (lvl >= 21 && lvl <= 25) return { mandatory: lvl === 21 ? ['platform'] : [], chance: { ...base, platform: lvl === 21 ? 0 : 0.5 } };
  if (lvl >= 26 && lvl <= 29) return { mandatory: ['live'], chance: { ...base, live: 0 } };
  return { mandatory: [], chance: base };
}

/**
 * Assemble the fine-print lines for a poster.
 *
 * Mandatory copy comes first in the level's listed order, then optional lines by chance (only copy for mechanics
 * available on the level). Each entry is one line item; `maxLines` is checked against the joined paragraph with
 * `measure` (defaults to a character estimate), choosing short bands first and upgrading to long bands only when
 * the block still fits. Mandatory lines are never dropped: if they cannot fit even in short bands the result has
 * `overflow: true`.
 * @param {import('../core/rng.js').Rng} rng
 * @param {{ level: number, lang: Lang, device?: 'desktop'|'touch'|'mouse', newMechanics?: string[], requiredMechanics?: string[],
 *   mustInclude?: string[], targetDisplay?: Display|null, paletteDisplay?: string|null, maxLines?: number,
 *   recent?: string[], sessionSeed?: string, measure?: (text: string) => number }} opts
 * @returns {{ lines: {text:string, setId:string, band:'short'|'long', entryId:string}[], mandatorySetIds: string[],
 *   comboKey: string, overflow: boolean, text: string, lineCount: number }}
 */
export function assembleFinePrint(rng, opts) {
  const recent = (opts.recent || []).map(String);
  let best = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = assembleOnce(rng, opts, new Set(recent.flatMap((k) => k.split('|'))));
    best = r;
    if (!recent.includes(r.comboKey)) break;
  }
  return /** @type {NonNullable<typeof best>} */ (best);
}

/** @param {import('../core/rng.js').Rng} rng @param {Parameters<typeof assembleFinePrint>[1]} opts @param {Set<string>} recentIds */
function assembleOnce(rng, opts, recentIds) {
  const { level, lang } = opts;
  const lvl = Math.max(0, Math.floor(level));
  const maxLines = opts.maxLines ?? (lvl <= 8 ? 4 : 6);
  const measure = opts.measure || estimateLines;
  const device = opts.device === 'touch' ? 'touch' : 'mouse';
  const sets = copySets(lang);
  const required = (opts.requiredMechanics || []).map((m) => ALIAS[m] || m);
  const fresh = (opts.newMechanics || []).map((m) => ALIAS[m] || m);
  const avail = availableSets(lvl, [...required, ...fresh]);
  const plan = finePlan(lvl, () => rng.chance(0.5));
  const joiner = lang === 'ja' ? '' : ' ';

  /** mandatory sets: the level table, newly introduced mechanics (level 10+ rule applies to all levels), must-include */
  const mandatory = [...plan.mandatory];
  const FRESH_SET = { rotate: 'rotate', mix: 'explicitMix', palette: 'palette', platform: 'platform', live: 'live' };
  if (lvl > 0) for (const m of fresh) { const s = FRESH_SET[m]; if (s && !mandatory.includes(s)) mandatory.push(s); }
  for (const s of opts.mustInclude || []) if (!mandatory.includes(s)) mandatory.push(s);
  // the grid cue is a once-per-session hint: placed right after the mandatory copy, but never beyond maxLines
  const gridCue = lvl >= 1 && lvl <= 5 && gridCueLevel(opts.sessionSeed || '') === lvl && !mandatory.includes('grid');
  for (const s of mandatory) avail.add(s);
  if (gridCue) avail.add('grid');

  const colourOk = !!opts.targetDisplay && opts.targetDisplay.mode === 'name';
  const vals = { colour: opts.targetDisplay?.text, palette: opts.paletteDisplay || undefined };
  const used = new Set();

  /** pick an entry of a set that fits the context */
  const pickEntry = (setId) => {
    const list = (sets[setId] || []).filter((e) => {
      if (used.has(e.id)) return false;
      if (e.device !== 'any' && e.device !== device) return false;
      const t = e.short + e.long;
      if (/\{colour/.test(t) && !colourOk) return false;
      if (/\{palette/.test(t) && !vals.palette) return false;
      return true;
    });
    if (!list.length) return null;
    return rng.weighted(list, (e) => (recentIds.has(e.id) ? RECENT_WEIGHT : 1));
  };

  /** @type {{ entry: CopyEntry, band: 'short'|'long', setId: string, texts: Record<'short'|'long', string> }[]} */
  const chosen = [];
  const paragraph = (items) => items.map((c) => c.texts[c.band]).join(joiner);
  const linesOf = (items) => (items.length ? measure(paragraph(items)) : 0);
  const add = (setId, mandatoryFlag) => {
    const entry = pickEntry(setId);
    if (!entry) return false;
    used.add(entry.id);
    const texts = { short: fillCopy(entry.short, lang, vals), long: fillCopy(entry.long, lang, vals) };
    if (texts.short == null || texts.long == null) return false;
    const item = { entry, band: /** @type {'short'|'long'} */ ('short'), setId, texts: /** @type {any} */ (texts) };
    if (!mandatoryFlag && linesOf([...chosen, item]) > maxLines) { used.delete(entry.id); return false; }
    chosen.push(item);
    return true;
  };

  const mandatoryDone = [];
  for (const s of mandatory) if (add(s, true)) mandatoryDone.push(s);
  if (gridCue) add('grid', false);

  // optional lines, in a random order, each only if its set is available on this level and the block still fits
  const optional = rng.shuffle(Object.keys(plan.chance)).filter((s) => avail.has(s) && !mandatory.includes(s));
  const chance = { ...plan.chance };
  if (lvl >= 1 && lvl <= 5 && avail.has('grid') && !mandatory.includes('grid')) { chance.grid = 0.25; optional.push('grid'); }
  for (const s of required) if (avail.has(s) && !mandatory.includes(s)) { chance[s] = Math.max(chance[s] || 0, 0.6); if (!optional.includes(s)) optional.push(s); }
  if (lvl >= 10) { /* mostly chance: a second mix cue is never forced */ }
  for (const s of optional) if (rng.chance(chance[s] || 0)) add(s, false);

  // upgrade some lines to the long band while the block still fits
  for (const i of rng.shuffle(chosen.map((_, k) => k))) {
    if (!rng.chance(lvl <= 8 ? 0.4 : 0.5)) continue;
    chosen[i].band = 'long';
    if (linesOf(chosen) > maxLines) chosen[i].band = 'short';
  }

  const lines = chosen.map((c) => ({ text: c.texts[c.band], setId: c.setId, band: c.band, entryId: c.entry.id }));
  const text = lines.map((l) => l.text).join(joiner);
  const lineCount = lines.length ? measure(text) : 0;
  return { lines, mandatorySetIds: mandatoryDone, comboKey: lines.map((l) => l.entryId).join('|'), overflow: linesOf(chosen.filter((c) => mandatoryDone.includes(c.setId))) > maxLines, text, lineCount };
}

// ---- primary and secondary text (3.5) ----------------------------------------------------------------

/** @param {import('../core/rng.js').Rng} rng @param {Lang} lang @param {string} key */
function keyWord(rng, lang, key) {
  const list = keyWords(lang)[key];
  return list && list.length ? rng.pick(list) : null;
}

/**
 * Primary and secondary poster text for a level.
 * @param {import('../core/rng.js').Rng} rng
 * @param {{ level: number, lang: Lang, targetDisplay?: Display|null, levelText?: string, newMechanic?: string|null, paletteName?: string|null }} o
 * @returns {{ primary: {text:string, kind:string}, secondary: {text:string, kind:string}|null }}
 */
export function primarySecondaryText(rng, o) {
  const { level, lang } = o;
  const lvl = Math.max(0, Math.floor(level));
  const levelText = o.levelText ?? String(lvl);
  const mech = o.newMechanic ? ALIAS[o.newMechanic] || o.newMechanic : null;
  const colour = o.targetDisplay?.text;
  const mechWord = mech ? keyWord(rng, lang, mech) : null;
  const L = { text: levelText, kind: 'level' };

  if (lvl === 0) {
    const t = rng.pick(copySets(lang).title);
    return { primary: { text: fillCopy(t.short, lang, {}) ?? t.short, kind: 'title' }, secondary: L };
  }
  if (lvl <= 4) {
    const key = mech === 'rotate' || (lvl >= 3 && rng.chance(0.4)) ? 'rotate' : 'drag';
    const word = { text: keyWord(rng, lang, key) ?? '', kind: 'word' };
    return rng.chance(0.5) ? { primary: L, secondary: word } : { primary: word, secondary: L };
  }
  if (lvl <= 8) {
    const mixWord = { text: keyWord(rng, lang, 'mix') ?? '', kind: 'word' };
    return { primary: { text: colour ?? levelText, kind: colour ? 'colour' : 'level' }, secondary: mixWord };
  }
  const palette = lvl >= 20 && o.paletteName ? { text: o.paletteName, kind: 'palette' } : null;
  const colourItem = colour ? { text: colour, kind: 'colour' } : null;
  const target = palette && rng.chance(0.4) ? palette : colourItem;
  const wantColourPrimary = !!target && rng.chance(0.5);
  const word = mechWord ? { text: mechWord, kind: 'word' } : null;
  if (wantColourPrimary) return { primary: /** @type {any} */ (target), secondary: word ?? L };
  return { primary: L, secondary: word ?? target ?? null };
}

// ---- palette names (5.5) ------------------------------------------------------------------------------

const SECTORS = PAL.sectors;
const sectorOf = (h) => {
  const x = ((h % 360) + 360) % 360;
  for (const [id, a, b] of SECTORS) if ((x >= a && x < b) || (x + 360 >= a && x + 360 < b)) return id;
  return 'red';
};

/**
 * The id of the palette's measured character: hue sector (or neutral/mixed) crossed with lightness.
 * @param {string[]} colourIds
 */
export function paletteCharacter(colourIds) {
  const recs = colourIds.map((id) => getColour(id)).filter(Boolean);
  if (!recs.length) return 'mixed-soft';
  const L = recs.reduce((a, c) => a + c.oklch[0], 0) / recs.length;
  const C = recs.reduce((a, c) => a + c.oklch[1], 0) / recs.length;
  const band = L > PAL.lightness.light ? 'light' : L < PAL.lightness.dark ? 'dark' : 'mid';
  const chromatic = recs.filter((c) => c.oklch[1] >= PAL.neutralChroma);
  if (C < PAL.neutralChroma || !chromatic.length) return `neutral-${band}`;
  let x = 0; let y = 0;
  for (const c of chromatic) { x += Math.cos((c.oklch[2] * Math.PI) / 180); y += Math.sin((c.oklch[2] * Math.PI) / 180); }
  const R = Math.hypot(x, y) / chromatic.length;
  if (chromatic.length >= 2 && R < 0.55) {
    if (C > 0.14) return 'mixed-bright';
    if (L > 0.8) return 'mixed-soft';
    if (L < 0.42) return 'mixed-deep';
    const warm = recs.filter((c) => c.temperature === 'warm').length / recs.length;
    const cool = recs.filter((c) => c.temperature === 'cool').length / recs.length;
    return warm > 0.6 ? 'mixed-warm' : cool > 0.6 ? 'mixed-cool' : 'mixed-bright';
  }
  const hue = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return `${sectorOf(hue)}-${band}`;
}

/**
 * Plain-language palette name in a language, chosen from the palette's colours.
 * @param {import('../core/rng.js').Rng|null} _rng reserved (names are deterministic per palette)
 * @param {string[]} colourIds @param {Lang} lang
 */
export function paletteName(_rng, colourIds, lang) {
  const id = paletteCharacter(colourIds);
  const entry = /** @type {Record<string, Record<string,string>>} */ (PAL.names)[id];
  return entry[lang] || entry.en;
}


/** Chance of each optional editorial line. */
export const EDITORIAL_RATES = Object.freeze({ subhead: 0.55, caption: 0.45, meta: 0.8, date: 0.75, edition: 0.6, smallprint: 0.5 });
/** Plausible year range for dates (the modernist poster era). */
export const EDITORIAL_YEARS = Object.freeze([1919, 1975]);
const HEADLINE_TEMPLATE_SHARE = 0.55;

/** @param {any} x */
const textOf = (x) => (typeof x === 'string' ? x : x.t);
/** @param {any} x @param {string|undefined} style */
const styleWeight = (x, style) => (style && typeof x === 'object' && x.tags ? (x.tags.includes(style) ? 3 : 1) : 1);

/**
 * Assemble editorial poster text (headline, subhead, caption, metadata, date, edition, small print).
 * @param {import('../core/rng.js').Rng} rng
 * @param {{ lang?: Lang, styleFamily?: string, level?: number, levelText?: string, recent?: string[],
 *   include?: Partial<Record<'subhead'|'caption'|'meta'|'date'|'edition'|'smallprint', boolean>>,
 *   maxChars?: Partial<Record<'headline'|'subhead'|'caption'|'meta'|'date'|'edition'|'smallprint', number>> }} [opts]
 * @returns {{ headline: {text:string,meta:any}, subhead?: {text:string,meta:any}, caption?: {text:string,meta:any},
 *   meta?: {text:string,meta:any}, date?: {text:string,meta:any}, edition?: {text:string,meta:any},
 *   smallprint?: {text:string,meta:any}, comboKey: string }}
 */
export function assembleEditorial(rng, opts = {}) {
  const lang = /** @type {Lang} */ (LIBS[opts.lang || 'en'] ? opts.lang || 'en' : 'en');
  const E = LIBS[lang].editorial;
  const style = opts.styleFamily;
  const recent = new Set((opts.recent || []).flatMap((k) => k.split('|')));
  const limits = { headline: 30, subhead: 52, caption: 30, meta: 52, date: 30, edition: 24, smallprint: 64, ...(opts.maxChars || {}) };
  const include = opts.include || {};
  /** @type {any} */
  const out = {};
  const keys = [];
  const usedNouns = new Set();

  const pickFrom = (list, key, weight = (x) => styleWeight(x, style)) => {
    const idx = list.map((_, i) => i);
    const i = rng.weighted(idx, (j) => weight(list[j]) * (recent.has(`${key}${j}`) ? 0.15 : 1));
    return { item: list[i], tag: `${key}${i}` };
  };
  const noun = () => {
    const free = E.nouns.filter((n) => !usedNouns.has(n.w));
    const n = rng.weighted(free.length ? free : E.nouns, (x) => styleWeight(x, style));
    usedNouns.add(n.w);
    return n;
  };
  const fillEditorial = (tpl, n) => tpl
    .replace(/\{NA\}/g, () => { const x = noun(); return x.a || x.w; })
    .replace(/\{N\}/g, () => noun().w)
    .replace(/\{n\}/g, () => String(n.n)).replace(/\{k\}/g, () => String(n.k)).replace(/\{v\}/g, () => String(n.v));
  const numbers = () => {
    const k = rng.pick([12, 16, 20, 24, 30, 40, 50, 64, 100]);
    return { n: rng.int(1, Math.min(k, 99)), k, v: rng.int(1, 9) };
  };
  const set = (name, text, tag, extra = {}) => {
    text = applyContractions(text, lang);
    if (/[{}]/.test(text) || visualLength(text) > limits[name]) return false;
    out[name] = { text, meta: { lang, slot: name, tier: EDITORIAL_TIER[name], source: tag, ...extra } };
    keys.push(tag);
    return true;
  };

  // headline: themed fixed headline or a noun template
  for (let t = 0; t < 10 && !out.headline; t++) {
    if (rng.chance(HEADLINE_TEMPLATE_SHARE)) {
      usedNouns.clear();
      const { item, tag } = pickFrom(E.headlineTemplates, 'ht');
      const text = fillEditorial(textOf(item), numbers());
      set('headline', text, `${tag}:${[...usedNouns].join('+')}`, { kind: 'template' });
    } else {
      const { item, tag } = pickFrom(E.headlines, 'h');
      set('headline', textOf(item), tag, { kind: 'fixed' });
    }
  }
  if (!out.headline) set('headline', textOf(E.headlines[0]), 'h0', { kind: 'fixed' });

  const want = (k) => include[k] ?? rng.chance(EDITORIAL_RATES[k]);
  if (want('subhead')) {
    for (let t = 0; t < 4 && !out.subhead; t++) { const { item, tag } = pickFrom(E.subheads, 's'); set('subhead', textOf(item), tag); }
  }
  const nums = numbers();
  if (want('caption')) {
    for (let t = 0; t < 4 && !out.caption; t++) {
      const { item, tag } = pickFrom(E.captions, 'c');
      set('caption', fillEditorial(textOf(item), nums), tag);
    }
  }
  const date = formatEditorialDate(rng, lang);
  if (want('date')) set('date', date.text, `d${date.format}`, { year: date.year });
  if (want('meta')) {
    for (let t = 0; t < 4 && !out.meta; t++) {
      const { item, tag } = pickFrom(E.metaTemplates, 'm');
      const text = textOf(item)
        .replace('{city}', () => rng.pick(E.cities)).replace('{org}', () => rng.pick(E.organisations))
        .replace('{date}', () => date.text).replace('{Y}', () => String(date.year));
      if (out.date && textOf(item).includes('{date}')) continue;
      set('meta', text, tag);
    }
  }
  if (want('edition')) {
    const { item, tag } = pickFrom(E.editionFormats, 'e');
    const n = opts.levelText && visualLength(opts.levelText) <= 6 && rng.chance(0.4) && textOf(item).includes('{n}') ? { ...nums, n: opts.levelText } : nums;
    set('edition', fillEditorial(textOf(item), n), tag);
  }
  if (want('smallprint')) {
    for (let t = 0; t < 4 && !out.smallprint; t++) { const { item, tag } = pickFrom(E.smallprint, 'p'); set('smallprint', textOf(item), tag); }
  }
  out.comboKey = keys.join('|');
  return out;
}

/** Article contractions after {NA} substitution. */
const CONTRACTIONS = {
  fr: [[/\bde le /g, 'du '], [/\bde les /g, 'des '], [/(?<=^|\s)à le /g, 'au '], [/(?<=^|\s)à les /g, 'aux '], [/\b([Dd])e ([aeéèêiîoôuhAEÉIOU])/g, '$1’$2']],
  es: [[/\bde el /g, 'del '], [/\ba el /g, 'al ']],
};
/** @param {string} text @param {Lang} lang */
export function applyContractions(text, lang) {
  for (const [re, rep] of CONTRACTIONS[lang] || []) text = text.replace(re, rep);
  return text;
}

const EDITORIAL_TIER = { headline: 'primary', subhead: 'secondary', caption: 'tertiary', meta: 'tertiary', date: 'fine', edition: 'fine', smallprint: 'fine' };
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * A plausible poster date in the language's own conventions.
 * @param {import('../core/rng.js').Rng} rng @param {Lang} lang
 */
export function formatEditorialDate(rng, lang) {
  const E = LIBS[lang].editorial;
  const year = rng.int(EDITORIAL_YEARS[0], EDITORIAL_YEARS[1]);
  const m = rng.int(1, 12);
  const m2 = Math.min(12, m + rng.int(1, 3));
  const d = rng.int(1, DAYS_IN_MONTH[m - 1] - 6);
  const d2 = Math.min(DAYS_IN_MONTH[m - 1], d + rng.int(1, 6));
  const fi = rng.int(0, E.dateFormats.length - 1);
  const text = textOf(E.dateFormats[fi])
    .replace('{Y}', String(year)).replace('{M2}', E.months[m2 - 1]).replace('{M}', E.months[m - 1])
    .replace('{m}', String(m)).replace('{d2}', String(d2)).replace('{d}', String(d));
  return { text, year, format: fi };
}
