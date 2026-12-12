// @ts-check
// Modular poster copy: normalises the per-language component libraries and assembles validated combinations.
import EN from '../data/copy/en.json';
import FR from '../data/copy/fr.json';
import ES from '../data/copy/es.json';
import JA from '../data/copy/ja.json';
import KO from '../data/copy/ko.json';
import HI from '../data/copy/hi.json';
import VOCAB from '../data/vocabulary.json';
import { visualLength } from './numerals.js';

/** @typedef {"en"|"fr"|"es"|"ja"|"ko"|"hi"} Lang */
/** @typedef {"onb"|"dev"|"int"|"adv"|"end"} Stage */
/** @typedef {"objective"|"elaboration"|"instruction"|"explanation"|"fine"} Slot */
/**
 * @typedef {Object} Component
 * @property {string} id
 * @property {Lang} lang
 * @property {string} mechanic       copy mechanic, or "any" for generic fine print
 * @property {string[]} mechanics    fine print may name several (all must be active)
 * @property {Slot} slot
 * @property {string} text           template with {target} {swatch} {bg} {V:group} {level} placeholders
 * @property {Stage[]} fam           instruction stages it suits
 * @property {"any"|"touch"|"pointer"} device
 * @property {string[]} req          game mechanics that must be active
 * @property {string} form           imperative | noun | statement | fragment | continuation
 * @property {string[]} tags         grammar tags
 * @property {string[]} verbs        verb lemmas, for redundancy checks
 * @property {boolean} codeOk        reads well when {target} is a colour code
 * @property {string|null} after     form the objective must have (continuations)
 * @property {boolean} explicit      an explicit onboarding-grade instruction
 * @property {string} tier           default TextBlock tier
 * @property {number[]} difficulty   [min,max] difficulty-tier index band
 */

const LIBS = /** @type {Record<Lang, any>} */ ({ en: EN, fr: FR, es: ES, ja: JA, ko: KO, hi: HI });

/** Copy mechanics, in the order they are documented. */
export const COPY_MECHANICS = Object.freeze(['reach', 'route', 'obstacle', 'drag', 'rotate', 'mix', 'passTarget',
  'passBackground', 'difference', 'decoy', 'separate', 'rail', 'pivot']);
/** Always available: every level is about reaching the bottom along a route. */
export const UNIVERSAL_MECHANICS = Object.freeze(['reach', 'route']);
/** Game mechanic (LevelData.mechanics) → copy mechanics it brings into play. */
export const GAME_TO_COPY = Object.freeze({
  drag: ['drag', 'obstacle'], rotate: ['rotate'], obstacle: ['obstacle'], mix: ['mix', 'passTarget', 'passBackground'],
  difference: ['difference', 'passTarget', 'passBackground'], decoy: ['decoy'], rail: ['rail'], separate: ['separate'],
  pivot: ['pivot'], passable: ['passTarget', 'passBackground'], colour: ['passTarget', 'passBackground'],
  target: ['passTarget'], background: ['passBackground'],
});
/** Copy mechanics a NEWLY introduced game mechanic must be explained through (primary first). */
export const NEW_TO_COPY = Object.freeze({
  drag: ['drag'], rotate: ['rotate'], obstacle: ['obstacle'], mix: ['mix', 'passTarget'], difference: ['difference'],
  decoy: ['decoy'], rail: ['rail'], separate: ['separate'], pivot: ['pivot'], passable: ['passTarget', 'passBackground'],
  colour: ['passTarget', 'passBackground'], target: ['passTarget'], background: ['passBackground'],
});
/** Copy mechanics that need explicit introduction this level. @param {string[]} newMechanics @param {string[]} active */
export function newCopyMechanics(newMechanics, active) {
  const out = [];
  for (const g of newMechanics || []) {
    for (const m of NEW_TO_COPY[g] || (COPY_MECHANICS.includes(g) ? [g] : [])) {
      if (!out.includes(m) && active.includes(m)) out.push(m);
    }
  }
  return out;
}
export const SLOTS = Object.freeze(['objective', 'elaboration', 'instruction', 'explanation', 'fine']);
/** Max visual length (Latin-char units; CJK counts 2) per slot. */
export const SLOT_LIMITS = Object.freeze({ objective: 34, elaboration: 60, instruction: 64, explanation: 96, fine: 110 });
const SLOT_TIER = { objective: 'secondary', elaboration: 'tertiary', instruction: 'tertiary', explanation: 'fine', fine: 'fine' };
const DEFAULT_FORM = { objective: 'imperative', elaboration: 'statement', instruction: 'imperative', explanation: 'statement', fine: 'fragment' };
const STAGE_ORDER = { onb: 0, dev: 1, int: 2, adv: 3, end: 4 };
const TIER_INDEX = { onboarding: 0, beginner: 1, easy: 2, intermediate: 3, advanced: 4, expert: 5 };
const TIER_STAGE = /** @type {Record<string,Stage>} */ ({ onboarding: 'onb', beginner: 'dev', easy: 'dev', intermediate: 'int', advanced: 'adv', expert: 'adv' });
/** Chance an explicit instruction appears for the most-needed (non-new) mechanic, by stage. */
export const INSTRUCTION_RATE = Object.freeze({ onb: 1, dev: 0.65, int: 0.3, adv: 0.12, end: 0.05 });
const ELABORATION_RATE = { onb: 0.5, dev: 0.45, int: 0.35, adv: 0.3, end: 0.25 };
const EXPLANATION_RATE = { onb: 0.5, dev: 0.35, int: 0.25, adv: 0.15, end: 0.1 };
const FINE_RATE = 0.35;
/** Familiarity count thresholds: fewer than N prior appearances → stage. */
const FAMILIARITY_STAGES = [[2, 'onb'], [6, 'dev'], [14, 'int']];
export const ENDLESS_FROM_LEVEL = 60;

const FAM_CODES = { onb: 'onb', dev: 'dev', int: 'int', adv: 'adv' };
const LATIN = new Set(['en', 'fr', 'es']);

/** @param {any} raw @param {Lang} lang @param {string} mechanic @param {Slot} slot @param {number} i @returns {Component} */
function normaliseEntry(raw, lang, mechanic, slot, i) {
  const e = typeof raw === 'string' ? { t: raw } : raw;
  const text = String(e.t);
  /** @type {Stage[]} */
  let fam;
  if (e.f) fam = e.f.map((x) => FAM_CODES[x] || x);
  else fam = slot === 'instruction' ? ['dev', 'int', 'adv'] : ['onb', 'dev', 'int', 'adv'];
  if (fam.includes('adv') && !fam.includes('end')) fam = [...fam, 'end'];
  const form = e.form || e.after && 'continuation' || DEFAULT_FORM[slot];
  const tags = [];
  if (/\{target(:[^}]+)?\}/.test(text)) tags.push('takes-colour-name');
  if (text.includes('{swatch}')) tags.push('takes-swatch-reference');
  if (text.includes('{bg}')) tags.push('takes-background-reference');
  if (/\{V:\w+\}/.test(text)) tags.push('needs-object', 'takes-verb');
  if (text.includes('{level}')) tags.push('takes-level');
  tags.push(form === 'continuation' ? 'continuation' : form === 'imperative' ? 'imperative-verb-phrase' : form === 'noun' ? 'noun-phrase' : form);
  let verbs = e.v ? e.v.slice() : [];
  if (!e.v && LATIN.has(lang) && (form === 'imperative' || form === 'continuation')) {
    const first = text.replace(/^(then|and|puis|et|y luego|y)\s+/i, '').split(/[\s:,]+/)[0].toLowerCase();
    if (first && !first.startsWith('{')) verbs.push(first);
  }
  const explicit = slot === 'instruction' && fam.includes('onb');
  const mechanics = e.m ? e.m.slice() : (mechanic === 'any' ? [] : [mechanic]);
  return {
    id: `${lang}.${mechanic}.${slot}.${i}`, lang, mechanic, mechanics, slot, text, fam, device: e.d || 'any',
    req: e.req ? e.req.slice() : [], form, tags, verbs, codeOk: !!e.code || !tags.includes('takes-colour-name'),
    after: e.after || null, explicit, tier: SLOT_TIER[slot], difficulty: e.difficulty || [0, 5],
  };
}

/** @type {Map<Lang, Component[]>} */
const CACHE = new Map();

/** All normalised components of one language (or every language). @param {Lang} [lang] @returns {Component[]} */
export function allComponents(lang) {
  if (!lang) return /** @type {Lang[]} */ (Object.keys(LIBS)).flatMap((l) => allComponents(l));
  if (CACHE.has(lang)) return /** @type {Component[]} */ (CACHE.get(lang));
  const lib = LIBS[lang];
  if (!lib) throw new Error(`copy: no library for ${lang}`);
  /** @type {Component[]} */
  const out = [];
  for (const [m, slots] of Object.entries(lib.mechanics)) {
    for (const slot of ['objective', 'elaboration', 'instruction', 'explanation']) {
      (slots[slot] || []).forEach((raw, i) => out.push(normaliseEntry(raw, lang, m, /** @type {Slot} */ (slot), i)));
    }
  }
  (lib.fine || []).forEach((raw, i) => {
    const c = normaliseEntry(raw, lang, 'any', 'fine', i);
    c.id = `${lang}.fine.${i}`;
    if (c.mechanics.length) c.mechanic = c.mechanics[0];
    out.push(c);
  });
  CACHE.set(lang, out);
  return out;
}

/** Raw library data (refs, editorial) for a language. @param {Lang} lang */
export const copyLibrary = (lang) => LIBS[lang];

/** Counts per language → mechanic → slot. */
export function libraryStats() {
  /** @type {Record<string, any>} */
  const stats = {};
  for (const lang of /** @type {Lang[]} */ (Object.keys(LIBS))) {
    const s = { total: 0, fine: 0, mechanics: {} };
    for (const c of allComponents(lang)) {
      s.total++;
      if (c.slot === 'fine') { s.fine++; continue; }
      s.mechanics[c.mechanic] ??= { objective: 0, elaboration: 0, instruction: 0, explanation: 0 };
      s.mechanics[c.mechanic][c.slot]++;
    }
    stats[lang] = s;
  }
  return stats;
}

/** Copy mechanics active for a set of game mechanics. @param {string[]} gameMechanics */
export function mechanicsForGame(gameMechanics) {
  const out = new Set(UNIVERSAL_MECHANICS);
  for (const g of gameMechanics || []) {
    for (const m of GAME_TO_COPY[g] || (COPY_MECHANICS.includes(g) ? [g] : [])) out.add(m);
  }
  return [...out];
}

/**
 * Instruction stage for one mechanic (prompt §3.6). New or escalated mechanics are always "onb" (explicit).
 * @param {string} mechanic
 * @param {{ newMechanics?: string[], familiarity?: Record<string,number>, tier?: string, level?: number }} opts
 * @returns {Stage}
 */
export function instructionStage(mechanic, opts) {
  const newCopy = newCopyMechanics(opts.newMechanics || [], COPY_MECHANICS);
  if (newCopy.includes(mechanic) || (opts.newMechanics || []).includes(mechanic)) return 'onb';
  const count = familiarityCount(mechanic, opts.familiarity || {});
  /** @type {Stage} */
  let byCount = 'adv';
  for (const [n, st] of FAMILIARITY_STAGES) { if (count < /** @type {number} */ (n)) { byCount = /** @type {Stage} */ (st); break; } }
  const byTier = TIER_STAGE[opts.tier || ''] || 'dev';
  let stage = STAGE_ORDER[byCount] <= STAGE_ORDER[byTier] ? byCount : byTier;
  if (stage === 'adv' && (opts.level ?? 0) >= ENDLESS_FROM_LEVEL) stage = 'end';
  return stage;
}

/** Familiarity is keyed by game mechanic; copy mechanics inherit the max of their sources. */
function familiarityCount(mechanic, fam) {
  if (fam[mechanic] != null) return fam[mechanic];
  let best = 0, found = false;
  for (const [g, ms] of Object.entries(GAME_TO_COPY)) {
    if (ms.includes(mechanic) && fam[g] != null) { best = Math.max(best, fam[g]); found = true; }
  }
  if (!found && UNIVERSAL_MECHANICS.includes(mechanic)) return Math.max(0, ...Object.values(fam));
  return best;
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

/** @param {number} x */
const stageIdx = (x) => STAGE_ORDER[x];
const FAMILIARITY_STAGE = { onboarding: 'onb', developing: 'dev', intermediate: 'int', advanced: 'adv' };

/**
 * Pick a vocabulary word for a verb slot, constrained by the instruction stage.
 * onb → canonical words only; dev → exact synonyms; int → + contextual; adv/end → all incl. evocative.
 * @param {import('../core/rng.js').Rng} rng @param {Lang} lang @param {string} group @param {Stage} stage
 * @param {Set<string>} usedVerbs
 */
export function pickVerb(rng, lang, group, stage, usedVerbs = new Set()) {
  if (lang === 'en') {
    const g = VOCAB.groups[group];
    if (!g) return null;
    const ok = g.words.filter((w) => {
      if (w.word === 'difference') return false; // noun only
      if (usedVerbs.has(w.word.split(' ')[0])) return false;
      const f = FAMILIARITY_STAGE[w.familiarity];
      if (stage === 'onb') return !!w.canonical;
      if (stageIdx(f) > stageIdx(stage === 'end' ? 'adv' : stage)) return false;
      if (stage === 'dev') return w.kind === 'exact';
      if (stage === 'int') return w.kind !== 'evocative';
      return true;
    });
    if (!ok.length) return null;
    return rng.weighted(ok, (w) => w.poster).word;
  }
  const list = VOCAB.byLang[lang]?.[group];
  if (!list) return null;
  const ok = list.filter(([w, f]) => !usedVerbs.has(w) && stageIdx(FAMILIARITY_STAGE[f]) <= stageIdx(stage === 'end' ? 'adv' : stage)
    && (stage !== 'onb' || f === 'onboarding'));
  if (!ok.length) return null;
  return rng.pick(ok)[0];
}

/**
 * Fill a component's placeholders. Returns null when a required value is missing.
 * @param {import('../core/rng.js').Rng} rng
 * @param {Component} c
 * @param {{ lang: Lang, stage: Stage, targetDisplay?: {mode:string,text:string}|null, backgroundDisplay?: {mode:string,text:string}|null, levelText?: string, usedVerbs: Set<string> }} ctx
 */
export function fillTemplate(rng, c, ctx) {
  const lib = LIBS[ctx.lang];
  /** @type {string[]} */
  const verbs = [];
  let failed = false;
  let text = c.text.replace(/\{(\w+)(?::([^}]+))?\}/g, (whole, key, arg) => {
    switch (key) {
      case 'target': {
        if (!ctx.targetDisplay) { failed = true; return whole; }
        const t = ctx.targetDisplay.text;
        return arg ? t + (ctx.lang === 'ko' ? koParticle(t, arg) : '') : t;
      }
      case 'swatch': return rng.pick(lib.refs.swatch);
      case 'bg': {
        if (ctx.backgroundDisplay && ctx.backgroundDisplay.mode === 'name' && ctx.lang === 'en') return `the ${ctx.backgroundDisplay.text}`;
        return rng.pick(lib.refs.bg);
      }
      case 'level': {
        if (ctx.levelText == null) { failed = true; return whole; }
        return ctx.levelText;
      }
      case 'V': {
        const w = pickVerb(rng, ctx.lang, arg, ctx.stage, ctx.usedVerbs);
        if (!w) { failed = true; return whole; }
        verbs.push(w.split(' ')[0].toLowerCase());
        return w;
      }
      default: return whole;
    }
  });
  if (failed) return null;
  if (LATIN.has(ctx.lang) && c.form !== 'continuation') text = text.charAt(0).toUpperCase() + text.slice(1);
  return { text, verbs };
}

// ---- validation helpers -------------------------------------------------------------------------

const STOP = {
  en: 'a an the to of in on at by for and or but it its it’s is are be as so then than with into onto from this that what you your one not no only every each all can can’t don’t doesn’t up out off'.split(' '),
  fr: 'le la les l un une des de du d à au aux et ou en sur par pour dans ce cette ces se sa son ses qui que ne pas plus est sont puis tout toute tous chaque'.split(' '),
  es: 'el la los las lo un una unos unas de del al a y o en con por para que se su sus es son no más cada todo toda luego'.split(' '),
  hi: 'को में से की का के और है हैं पर ही तक एक यह वह भी नहीं फिर हर कि'.split(' '),
};
/** Words that appear in most parts by nature; sharing them is not redundancy. */
const UBIQUITOUS = {
  en: ['ball', 'shape', 'colour', 'color', 'piece'], fr: ['bille', 'balle', 'forme', 'couleur'],
  es: ['bola', 'forma', 'color'], ja: ['ボール', '図', '形', '色'], ko: ['공', '도형', '색'], hi: ['गेंद', 'आकृति', 'आकृतियों', 'आकृतियाँ', 'रंग'],
};

/** Content tokens used for redundancy checks. @param {string} text @param {Lang} lang */
export function contentTokens(text, lang) {
  const t = text.toLowerCase();
  if (lang === 'ja') {
    const out = new Set();
    for (const ch of t.match(/[\u3400-\u9fff]/g) || []) if (!UBIQUITOUS.ja.includes(ch)) out.add(ch);
    for (const run of t.match(/[\u30a0-\u30ffー]{2,}/g) || []) if (!UBIQUITOUS.ja.includes(run)) out.add(run);
    return out;
  }
  const words = t.split(/[\s,.:;!?¿¡()«»"'’/·—–-]+/).filter(Boolean);
  const out = new Set();
  for (let w of words) {
    if (lang === 'ko') { if (w.length < 2) continue; w = w.slice(0, 2); }
    else if (lang !== 'hi') {
      if ((STOP[lang] || []).includes(w)) continue;
      if (w.length > 3 && w.endsWith('s')) w = w.slice(0, -1);
    } else if (STOP.hi.includes(w)) continue;
    if ((UBIQUITOUS[lang] || []).includes(w)) continue;
    out.add(w);
  }
  return out;
}

/** True when two assembled parts say the same thing. */
export function isRedundant(a, b, lang) {
  if (a.verbs.some((v) => b.verbs.includes(v))) return true;
  const ta = contentTokens(a.text, lang), tb = contentTokens(b.text, lang);
  let shared = 0;
  for (const x of ta) if (tb.has(x)) shared++;
  const min = Math.min(ta.size, tb.size);
  return shared >= 2 || (min > 0 && shared / min >= 0.5);
}

// ---- assembly ----------------------------------------------------------------------------------

/**
 * @typedef {Object} CopyOptions
 * @property {string[]} mechanics            active game mechanics (LevelData.mechanics)
 * @property {string[]} [newMechanics]       introduced or substantially escalated this level
 * @property {string} [tier]                 difficulty tier
 * @property {number} [level]
 * @property {Lang} [lang]
 * @property {"any"|"touch"|"pointer"} [device]
 * @property {Record<string,number>} [familiarity]   prior levels featuring each game mechanic
 * @property {string[]} [recent]             recent comboKeys
 * @property {{mode:string,text:string}|null} [targetDisplay]
 * @property {{mode:string,text:string}|null} [backgroundDisplay]
 * @property {string} [levelText]
 * @property {Partial<Record<Slot,number>>} [maxChars]
 * @property {Partial<Record<Slot,boolean>>} [slots]  force (true) or suppress (false) optional slots
 */

/**
 * Assemble poster copy for a level. Deterministic for a given rng state.
 * @param {import('../core/rng.js').Rng} rng
 * @param {CopyOptions} opts
 * @returns {{ objective: {text:string,meta:any}, elaboration?: {text:string,meta:any}, instruction?: {text:string,meta:any},
 *   explanation?: {text:string,meta:any}, fine?: {text:string,meta:any}, extraInstructions: {text:string,meta:any}[],
 *   comboKey: string, stages: Record<string,Stage> }}
 */
export function assembleCopy(rng, opts) {
  const recent = new Set(opts.recent || []);
  let best = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const out = assembleOnce(rng, opts);
    if (!recent.has(out.comboKey)) return out;
    best ??= out;
  }
  return /** @type {any} */ (best);
}

/** @param {import('../core/rng.js').Rng} rng @param {CopyOptions} opts */
function assembleOnce(rng, opts) {
  const lang = /** @type {Lang} */ (LIBS[opts.lang || 'en'] ? opts.lang || 'en' : 'en');
  const device = opts.device || 'any';
  const game = new Set(opts.mechanics || []);
  const active = mechanicsForGame([...game]);
  const newCopy = newCopyMechanics(opts.newMechanics || [], active);
  const stageOpts = { newMechanics: opts.newMechanics, familiarity: opts.familiarity, tier: opts.tier, level: opts.level };
  /** @type {Record<string,Stage>} */
  const stages = {};
  for (const m of active) stages[m] = instructionStage(m, stageOpts);
  const tierStage = TIER_STAGE[opts.tier || ''] || 'dev';
  const globalStage = /** @type {Stage} */ (tierStage === 'adv' && (opts.level ?? 0) >= ENDLESS_FROM_LEVEL ? 'end' : tierStage);
  const tierIdx = TIER_INDEX[opts.tier || ''] ?? 1;
  const limits = { ...SLOT_LIMITS, ...(opts.maxChars || {}) };
  const recentIds = new Set((opts.recent || []).flatMap((k) => k.split('|')));
  const comps = allComponents(lang);

  /** @type {Record<string, {text:string,meta:any,verbs:string[]}>} */
  const chosen = {};
  const usedVerbs = new Set();
  /** @type {{text:string,meta:any,verbs:string[]}[]} */
  const extraInstructions = [];
  let targetUses = 0, swatchUses = 0;

  const deviceOk = (c) => c.device === 'any' || c.device === device;
  const reqOk = (c) => c.req.every((r) => game.has(r));
  const mechOk = (c) => c.mechanics.every((m) => active.includes(m));

  /**
   * @param {Slot} outSlot
   * @param {Component[]} pool
   * @param {Stage} stage
   * @param {(c:Component)=>number} [weight]
   * @param {boolean} [register] false = extra line, not stored in its slot
   * @param {boolean} [strict] false = skip the redundancy check (last resort for mandatory explicit lines)
   */
  const choose = (outSlot, pool, stage, weight = () => 1, register = true, strict = true) => {
    const cands = pool.filter((c) => {
      if (!deviceOk(c) || !reqOk(c) || !mechOk(c)) return false;
      if (c.difficulty[0] > tierIdx || c.difficulty[1] < tierIdx) return false;
      if (!c.codeOk && opts.targetDisplay && opts.targetDisplay.mode !== 'name') return false;
      if (c.tags.includes('takes-colour-name') && (!opts.targetDisplay || targetUses >= 1)) return false;
      if (c.tags.includes('takes-swatch-reference') && swatchUses >= 1) return false;
      if (c.after && chosen.objective?.meta.form !== c.after) return false;
      return true;
    });
    let remaining = cands.slice();
    for (let tries = 0; tries < 24 && remaining.length; tries++) {
      const c = rng.weighted(remaining, (x) => weight(x) * (recentIds.has(x.id) ? 0.15 : 1));
      remaining = remaining.filter((x) => x !== c);
      const filled = fillTemplate(rng, c, { lang, stage, targetDisplay: opts.targetDisplay, backgroundDisplay: opts.backgroundDisplay, levelText: opts.levelText, usedVerbs });
      if (!filled) continue;
      if (visualLength(filled.text) > limits[outSlot]) continue;
      const part = { text: filled.text, verbs: [...c.verbs, ...filled.verbs], meta: null };
      if (strict && [...Object.values(chosen), ...extraInstructions].some((p) => isRedundant(part, /** @type {any} */ (p), lang))) continue;
      part.meta = {
        id: c.id, lang, mechanic: c.mechanic, slot: outSlot, sourceSlot: c.slot, tier: c.tier, form: c.form, tags: c.tags,
        verbs: part.verbs, device: c.device, fam: c.fam, explicit: c.explicit, stage,
      };
      for (const v of part.verbs) usedVerbs.add(v);
      if (c.tags.includes('takes-colour-name')) targetUses++;
      if (c.tags.includes('takes-swatch-reference')) swatchUses++;
      if (register) chosen[outSlot] = part;
      return part;
    }
    return null;
  };
  const famOk = (stage) => (c) => c.fam.includes(stage);
  const bySlot = (slot, m) => comps.filter((c) => c.slot === slot && (!m || c.mechanic === m));
  const explicitPool = (m) => bySlot('instruction', m).filter((c) => c.explicit);

  // Explicit instructions for every new mechanic (instruction, then explanation, then elaboration slots).
  const explicitSlots = /** @type {Slot[]} */ (['instruction', 'explanation', 'elaboration']);
  newCopy.forEach((m, i) => {
    const slot = explicitSlots[i];
    if (slot && choose(slot, explicitPool(m), 'onb')) return;
    // no free slot (or none fitted): keep it as an extra explicit line
    const extra = choose('instruction', explicitPool(m), 'onb', undefined, false)
      || choose('instruction', explicitPool(m), 'onb', undefined, false, false);
    if (extra) extraInstructions.push(extra);
  });

  // Objective: weighted toward new mechanics, reach, and the colour rule when it is in play.
  const objWeight = (c) => (newCopy.includes(c.mechanic) ? 4 : 1) * (c.mechanic === 'reach' ? 1.4 : 1)
    * (c.mechanic === 'passTarget' ? 1.3 : 1) * (c.mechanic === 'route' ? 1.1 : 1);
  const objStage = newCopy.length ? 'onb' : globalStage;
  const objective = choose('objective', bySlot('objective').filter((c) => active.includes(c.mechanic) && famOk(objStage === 'end' ? 'adv' : objStage)(c)), objStage, objWeight)
    || choose('objective', bySlot('objective', 'reach'), 'onb');
  if (!objective) throw new Error('assembleCopy: no objective available');

  // Instruction for the most-needed familiar mechanic, per the progressive policy.
  const forced = opts.slots || {};
  if (!chosen.instruction && forced.instruction !== false) {
    const nonUniversal = active.filter((m) => !UNIVERSAL_MECHANICS.includes(m));
    const candidates = (nonUniversal.length ? nonUniversal : active).slice()
      .sort((a, b) => STAGE_ORDER[stages[a]] - STAGE_ORDER[stages[b]] || a.localeCompare(b));
    const m = candidates[0];
    const st = stages[m] || globalStage;
    if (forced.instruction || rng.chance(INSTRUCTION_RATE[st])) {
      const pool = st === 'onb' ? explicitPool(m) : bySlot('instruction', m).filter(famOk(st));
      choose('instruction', pool, st) || choose('instruction', explicitPool(m), 'onb');
    }
  }
  if (!chosen.elaboration && forced.elaboration !== false && (forced.elaboration || rng.chance(ELABORATION_RATE[globalStage]))) {
    choose('elaboration', bySlot('elaboration').filter((c) => active.includes(c.mechanic)), globalStage,
      (c) => (c.mechanic === objective.meta.mechanic ? 2 : 1));
  }
  if (!chosen.explanation && forced.explanation !== false) {
    const wantNewExplain = newCopy.some((m) => ['difference', 'decoy', 'passTarget', 'passBackground', 'mix'].includes(m));
    if (forced.explanation || wantNewExplain || rng.chance(EXPLANATION_RATE[globalStage])) {
      choose('explanation', bySlot('explanation').filter((c) => active.includes(c.mechanic)), globalStage,
        (c) => (newCopy.includes(c.mechanic) ? 5 : 1));
    }
  }
  if (forced.fine !== false && (forced.fine || rng.chance(FINE_RATE))) {
    choose('fine', bySlot('fine'), globalStage, (c) => (c.mechanics.length ? 2 : 1));
  }

  /** @type {any} */
  const result = { extraInstructions, stages };
  const ids = [];
  for (const s of SLOTS) {
    if (chosen[s]) { result[s] = { text: chosen[s].text, meta: chosen[s].meta }; ids.push(chosen[s].meta.id); }
  }
  result.extraInstructions = extraInstructions.map((x) => ({ text: x.text, meta: x.meta }));
  for (const x of extraInstructions) ids.push(x.meta.id);
  result.comboKey = ids.join('|');
  return result;
}

// ---- editorial poster copy ----------------------------------------------------------------------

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
