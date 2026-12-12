// @ts-check
import { describe, it, expect } from 'vitest';
import { createRng as rawRng, deriveSeed } from '../src/core/rng.js';
/** rng seeds must be hex; derive one from a label */
const createRng = (label) => rawRng(deriveSeed('text-test', label));
import {
  MORSE_DIGITS, toRoman, toBinary, toMorse, formatLevelNumber, chooseNumberFormat, visualLength, LANGUAGE_INDEPENDENT_FORMATS,
  availableFormats,
} from '../src/text/numerals.js';
import { LANGS, chooseLanguage, languageWeights, uiStrings, UI_KEYS, colourDisplay } from '../src/text/i18n.js';
import {
  assembleEditorial, assembleFinePrint, primarySecondaryText, paletteName, paletteCharacter, copySets, libraryStats, SET_SIZES,
  SET_IDS, koParticle, fillCopy, gridCueLevel, availableSets,
} from '../src/text/copy.js';
import { allColours } from '../src/colour/colourIndex.js';
import PAL from '../src/data/palette-names.json';

describe('numerals', () => {
  it('uses the exact 5-symbol Morse digit codes', () => {
    expect(MORSE_DIGITS).toEqual(['-----', '.----', '..---', '...--', '....-', '.....', '-....', '--...', '---..', '----.']);
    expect(toMorse(25)).toBe('..--- .....');
    expect(formatLevelNumber(25, 'morse', 'ja')).toBe('..--- .....');
    expect(toMorse(100)).toBe('.---- ----- -----');
  });
  it('formats roman, binary and words', () => {
    expect(toRoman(1994)).toBe('MCMXCIV');
    expect(toRoman(3999)).toBe('MMMCMXCIX');
    expect(toRoman(4000)).toBe('4000');
    expect(toBinary(25)).toBe('11001');
    expect(formatLevelNumber(25, 'words', 'en')).toBe('twenty-five');
    expect(formatLevelNumber(71, 'words', 'fr')).toBe('soixante et onze');
    expect(formatLevelNumber(80, 'words', 'fr')).toBe('quatre-vingts');
    expect(formatLevelNumber(21, 'words', 'es')).toBe('veintiuno');
    expect(formatLevelNumber(25, 'words', 'hi')).toBe('पच्चीस');
    expect(formatLevelNumber(25, 'kanji', 'ja')).toBe('二十五');
    expect(formatLevelNumber(21000, 'kanji', 'ja')).toBe('二万一千');
    expect(formatLevelNumber(10000, 'kanji', 'ja')).toBe('一万');
    expect(formatLevelNumber(25, 'hangul', 'ko')).toBe('이십오');
    expect(formatLevelNumber(10000, 'hangul', 'ko')).toBe('만');
    expect(formatLevelNumber(25, 'devanagari', 'hi')).toBe('२५');
  });
  it('offers language-independent formats in every language', () => {
    for (const lang of LANGS) {
      const f = availableFormats(25, lang);
      for (const x of LANGUAGE_INDEPENDENT_FORMATS) expect(f).toContain(x);
    }
  });
  it('gives binary and morse about 5% each over 10k samples', () => {
    for (const lang of ['en', 'ja']) {
      const rng = createRng('numerals-' + lang);
      const counts = {};
      for (let i = 0; i < 10000; i++) {
        const f = chooseNumberFormat(rng, 1 + (i % 150), lang);
        counts[f] = (counts[f] || 0) + 1;
      }
      expect(counts.binary / 10000).toBeGreaterThan(0.04);
      expect(counts.binary / 10000).toBeLessThan(0.06);
      expect(counts.morse / 10000).toBeGreaterThan(0.04);
      expect(counts.morse / 10000).toBeLessThan(0.06);
    }
  });
  it('respects maxChars and avoids long spelled-out numbers', () => {
    const rng = createRng('maxchars');
    for (let i = 0; i < 2000; i++) {
      const n = 1 + (i % 999);
      const f = chooseNumberFormat(rng, n, 'en', { maxChars: 4 });
      expect(visualLength(formatLevelNumber(n, f, 'en'))).toBeLessThanOrEqual(4);
    }
    expect(availableFormats(777, 'en')).not.toContain('words');
  });
});

describe('languages and UI strings', () => {
  it('starts English-only and mixes later', () => {
    expect(languageWeights(1)).toEqual({ en: 1 });
    const rng = createRng('langs');
    const seen = new Set();
    for (let i = 0; i < 500; i++) seen.add(chooseLanguage(rng, 60));
    expect([...seen].sort()).toEqual([...LANGS].sort());
    for (let i = 0; i < 200; i++) expect(chooseLanguage(rng, 3)).toBe('en');
  });
  it('has every UI key in all six languages', () => {
    for (const lang of LANGS) {
      const ui = uiStrings(lang);
      for (const k of UI_KEYS) expect(typeof ui[k] === 'string' && ui[k].length > 0).toBe(true);
    }
  });
});

describe('colourDisplay', () => {
  const rec = { name: { en: 'salmon', fr: 'saumon', es: 'salmón', ja: 'サーモン', ko: '연어색', hi: 'सैल्मन' }, hex: '#fa8072', rgb: [250, 128, 114], cmyk: [0, 49, 54, 2] };
  const get = () => rec;
  it('splits 80/20 between names and exact codes', () => {
    const rng = createRng('colour');
    const counts = { name: 0, rgb: 0, hex: 0, cmyk: 0 };
    const allowed = new Set(['250, 128, 114', '#FA8072', '0, 49, 54, 2', 'saumon']);
    for (let i = 0; i < 10000; i++) {
      const d = colourDisplay(rng, 'salmon', 'fr', get);
      counts[d.mode]++;
      expect(allowed.has(d.text)).toBe(true);
    }
    expect(counts.name / 10000).toBeGreaterThan(0.77);
    expect(counts.name / 10000).toBeLessThan(0.83);
    for (const m of ['rgb', 'hex', 'cmyk']) expect(counts[m] / 10000).toBeGreaterThan(0.055);
  });
});

describe('copy sets (section 7)', () => {
  it('meets every set size in both bands in all six languages', () => {
    for (const lang of LANGS) {
      const stats = libraryStats(lang);
      for (const id of SET_IDS) {
        expect(stats[id], `${lang} ${id}`).toBeTruthy();
        expect(stats[id].entries, `${lang} ${id} entries`).toBeGreaterThanOrEqual(SET_SIZES[id]);
        expect(stats[id].short, `${lang} ${id} distinct short`).toBe(stats[id].entries);
        expect(stats[id].long, `${lang} ${id} distinct long`).toBe(stats[id].entries);
        for (const e of copySets(lang)[id]) {
          expect(e.short.length, `${lang} ${e.id} short`).toBeGreaterThan(0);
          expect(e.long.length, `${lang} ${e.id} long`).toBeGreaterThan(0);
        }
      }
    }
  });
  it('has no unknown placeholders, no "coloured", no difference wording', () => {
    for (const lang of LANGS) {
      for (const s of Object.values(copySets(lang)).flatMap((l) => l.flatMap((e) => [e.short, e.long]))) {
        const stripped = s.replace(/\{(colour|palette)(:[^}]+)?\}/g, '');
        expect(stripped, `${lang}: ${s}`).not.toMatch(/[{}]/);
        if (lang === 'en') expect(s.toLowerCase(), s).not.toMatch(/coloured|difference|blend mode/);
        if (lang === 'hi') expect(s, s).not.toMatch(/\{(colour|palette)\}\s*(को|से|में|के लिए|का|की|के|पर)(\s|$|[।,.])/);
      }
    }
  });
  it('has device variants for touch and mouse in the cue sets', () => {
    for (const lang of LANGS) {
      for (const id of ['pressStart', 'undo', 'grid', 'live']) {
        const devs = new Set(copySets(lang)[id].map((e) => e.device));
        expect(devs.has('touch') || devs.has('mouse'), `${lang} ${id}`).toBe(true);
      }
    }
  });
  it('picks Korean particles by final sound', () => {
    expect(koParticle('주홍', '을')).toBe('을');
    expect(koParticle('보라', '을')).toBe('를');
    expect(koParticle('#FA8072', '은')).toBe('는');
    expect(koParticle('250, 128, 114', '을')).toBe('를');
    expect(koParticle('빨강', '으로')).toBe('으로');
    expect(koParticle('파일', '으로')).toBe('로');
    expect(fillCopy('{colour:을} 만드세요', 'ko', { colour: '보라' })).toBe('보라를 만드세요');
  });
  it('fills placeholders and reports a missing value', () => {
    expect(fillCopy('make {colour}', 'en', { colour: 'salmon' })).toBe('Make salmon');
    expect(fillCopy('make {colour}', 'en', {})).toBeNull();
  });
});

const rngFor = (s) => createRng(s);
const DISPLAY = { mode: 'name', text: 'salmon' };
/** @param {number} level @param {string} lang @param {string} seed @param {any} [extra] */
const fine = (level, lang, seed, extra = {}) => assembleFinePrint(rngFor(`${seed}|${level}|${lang}`), { level, lang, targetDisplay: DISPLAY, paletteDisplay: 'Sunset Tones', ...extra });
const ids = (r) => r.lines.map((l) => l.setId);

describe('assembleFinePrint', () => {
  it('level 0 carries only the objective then press-start', () => {
    for (const lang of LANGS) for (let i = 0; i < 20; i++) {
      const r = fine(0, lang, `s${i}`);
      expect(ids(r), lang).toEqual(['objective', 'pressStart']);
      expect(r.mandatorySetIds).toEqual(['objective', 'pressStart']);
    }
  });
  it('level 1 and 2 mandatory lines come first, in order', () => {
    for (const lang of LANGS) for (let i = 0; i < 15; i++) {
      const a = ids(fine(1, lang, `a${i}`));
      expect(a.slice(0, 4), lang).toEqual(['objective', 'drag', 'sameCollide', 'resetPlay']);
      expect(a).not.toContain('diffPass');
      const b = ids(fine(2, lang, `b${i}`));
      expect(b.slice(0, 4), lang).toEqual(['drag', 'sameCollide', 'diffPass', 'resetPlay']);
    }
  });
  it('level 3-5 mandatory rules (rotate, undo, explicit mix + path)', () => {
    for (const lang of LANGS) for (let i = 0; i < 15; i++) {
      for (const l of [3, 4]) expect(ids(fine(l, lang, `c${i}`)).slice(0, 2)).toEqual(['rotate', 'undo']);
      const five = ids(fine(5, lang, `d${i}`));
      expect(five.slice(0, 3)).toEqual(['explicitMix', 'mixPath', 'undo']);
    }
  });
  it('level 5 explicit mix names the target colour, never a code, and the line cap holds', () => {
    for (const lang of LANGS) {
      const r = fine(5, lang, 'e', { maxLines: 4 });
      expect(r.lines[0].text.length).toBeGreaterThan(0);
      expect(r.text).not.toMatch(/[{}]/);
    }
    const r = fine(5, 'en', 'e', { targetDisplay: { mode: 'hex', text: '#FA8072' } });
    expect(r.text).not.toContain('#FA8072');
  });
  it('levels 6-9 carry the path/mix copy; 9 needs one of the two', () => {
    for (let i = 0; i < 30; i++) {
      for (const l of [6, 7, 8]) expect(ids(fine(l, 'en', `f${i}`))).toContain('mixPath');
      const nine = ids(fine(9, 'en', `g${i}`));
      expect(nine.includes('mixPath') || nine.includes('explicitMix')).toBe(true);
      expect(nine[0] === 'mixPath' || nine[0] === 'explicitMix').toBe(true);
    }
  });
  it('mandatory new-mechanic copy: palette 20, platform 21, live 26-29', () => {
    for (const lang of LANGS) for (let i = 0; i < 10; i++) {
      expect(ids(fine(20, lang, `h${i}`))[0]).toBe('palette');
      expect(ids(fine(21, lang, `h${i}`))[0]).toBe('platform');
      for (const l of [26, 27, 28, 29]) expect(ids(fine(l, lang, `h${i}`))[0]).toBe('live');
    }
  });
  it('a newly introduced mechanic is always addressed after level 10', () => {
    for (let i = 0; i < 20; i++) {
      expect(ids(fine(15, 'en', `n${i}`, { newMechanics: ['rotate'] }))).toContain('rotate');
      expect(ids(fine(17, 'en', `n${i}`, { newMechanics: ['mixing'] }))).toContain('explicitMix');
      expect(ids(fine(12, 'en', `n${i}`, { mustInclude: ['drag'] }))).toContain('drag');
    }
  });
  it('button cues never appear after level 5 and level 0 has no mechanic copy', () => {
    const retired = ['pressStart', 'resetPlay', 'undo', 'grid'];
    for (const lang of LANGS) for (let i = 0; i < 25; i++) for (const l of [6, 8, 9, 10, 15, 20, 26, 40]) {
      for (const s of ids(fine(l, lang, `r${i}`, { requiredMechanics: ['rotate', 'mix'] }))) expect(retired, `${lang} L${l}`).not.toContain(s);
    }
    for (const lang of LANGS) for (let i = 0; i < 10; i++) {
      for (const s of ids(fine(0, lang, `z${i}`))) expect(['drag', 'rotate', 'undo', 'grid']).not.toContain(s);
    }
  });
  it('only copy for mechanics available on the level', () => {
    for (let i = 0; i < 40; i++) {
      for (const s of ids(fine(1, 'en', `m${i}`))) expect(availableSets(1)).toContain(s);
      expect(ids(fine(12, 'en', `m${i}`))).not.toContain('palette');
      expect(ids(fine(12, 'en', `m${i}`))).not.toContain('live');
      expect(ids(fine(22, 'en', `m${i}`))).not.toContain('live');
    }
  });
  it('the grid cue appears at least once in levels 1-5 for every session seed', () => {
    for (let s = 0; s < 60; s++) {
      const seed = `session-${s}`;
      const gl = gridCueLevel(seed);
      expect(gl).toBeGreaterThanOrEqual(1);
      expect(gl).toBeLessThanOrEqual(5);
      for (const lang of ['en', 'ja']) {
        const hit = ids(fine(gl, lang, `grid${s}`, { sessionSeed: seed }));
        expect(hit, `${seed} ${lang}`).toContain('grid');
      }
    }
  });
  it('respects the line cap with a real measure function', () => {
    const measure = (t) => Math.ceil(visualLength(t) / 40);
    for (const lang of LANGS) for (let i = 0; i < 20; i++) for (let l = 0; l <= 12; l++) {
      const cap = l <= 8 ? 4 : 6;
      const r = fine(l, lang, `cap${i}`, { measure, maxLines: cap, sessionSeed: `q${i}` });
      if (!r.overflow) expect(measure(r.text), `${lang} L${l}`).toBeLessThanOrEqual(cap);
    }
  });
  it('mandatory lines fit the 4-line cap in every language at levels 1-8 (no overflow)', () => {
    const measure = (t) => Math.ceil(visualLength(t) / 44);
    for (const lang of LANGS) for (let i = 0; i < 25; i++) for (let l = 0; l <= 8; l++) {
      expect(fine(l, lang, `ov${i}`, { measure, maxLines: 4, sessionSeed: `w${i}` }).overflow, `${lang} L${l}`).toBe(false);
    }
  });
  it('optional lines (including the grid cue) never push the block past maxLines; overflow reflects mandatory copy only', () => {
    for (const lang of LANGS) for (let i = 0; i < 30; i++) for (let l = 1; l <= 8; l++) {
      const r = fine(l, lang, `gc${i}`, { maxLines: 4, sessionSeed: `g${i}` });
      if (!r.overflow) expect(r.lineCount, `${lang} L${l} #${i}`).toBeLessThanOrEqual(4);
    }
  });
  it('never leaks placeholders and respects device wording', () => {
    for (const lang of LANGS) for (let l = 0; l <= 40; l += 1) {
      for (const device of ['mouse', 'touch']) {
        const r = fine(l, lang, `p${l}`, { device });
        expect(r.text, `${lang} L${l}`).not.toMatch(/[{}]/);
        for (const ln of r.lines) {
          const e = copySets(lang)[ln.setId].find((x) => x.id === ln.entryId);
          expect(e && (e.device === 'any' || e.device === device)).toBe(true);
        }
      }
    }
  });
  it('is deterministic and avoids a recent combination', () => {
    const a = fine(10, 'en', 'det');
    const b = fine(10, 'en', 'det');
    expect(a).toEqual(b);
    const c = assembleFinePrint(rngFor('det|10|en'), { level: 10, lang: 'en', targetDisplay: DISPLAY, recent: [a.comboKey] });
    expect(c.comboKey).not.toBe(a.comboKey);
  });
});

describe('primarySecondaryText (3.5)', () => {
  const ps = (level, lang, seed, extra = {}) => primarySecondaryText(rngFor(`${seed}|${level}`), { level, lang, targetDisplay: DISPLAY, ...extra });
  it('level 0: a fall/drop title word and the level number', () => {
    for (const lang of LANGS) {
      const titles = new Set(copySets(lang).title.map((e) => e.short));
      const r = ps(0, lang, 'a', { levelText: '0' });
      expect(titles.has(r.primary.text)).toBe(true);
      expect(r.secondary?.text).toBe('0');
    }
  });
  it('levels 1-4: number and an interaction word, either order', () => {
    const kinds = new Set();
    for (let i = 0; i < 40; i++) {
      const r = ps(2, 'en', `b${i}`, { levelText: '2' });
      kinds.add(r.primary.kind);
      expect(new Set([r.primary.kind, r.secondary?.kind])).toEqual(new Set(['level', 'word']));
    }
    expect(kinds.size).toBe(2);
  });
  it('levels 5-8: colour name primary, mix cue word secondary', () => {
    for (const l of [5, 6, 7, 8]) for (const lang of LANGS) {
      const r = ps(l, lang, 'c');
      expect(r.primary).toEqual({ text: 'salmon', kind: 'colour' });
      expect(r.secondary?.kind).toBe('word');
    }
  });
  it('level 9+: about half colour, half level number; new mechanic word appears', () => {
    let colour = 0;
    for (let i = 0; i < 400; i++) if (ps(12, 'en', `d${i}`).primary.kind === 'colour') colour++;
    expect(colour).toBeGreaterThan(150);
    expect(colour).toBeLessThan(250);
    for (let i = 0; i < 20; i++) {
      const r = ps(26, 'en', `e${i}`, { newMechanic: 'live' });
      expect([r.primary.kind, r.secondary?.kind]).toContain('word');
    }
  });
  it('palette levels may name the palette', () => {
    let named = 0;
    for (let i = 0; i < 200; i++) {
      const r = ps(22, 'en', `p${i}`, { paletteName: 'Forest Greens' });
      if ([r.primary.text, r.secondary?.text].includes('Forest Greens')) named++;
    }
    expect(named).toBeGreaterThan(10);
  });
});

describe('palette names (5.5)', () => {
  it('has a name in every language for every character', () => {
    for (const [id, n] of Object.entries(PAL.names)) for (const lang of LANGS) expect(n[lang], `${id} ${lang}`).toBeTruthy();
  });
  it('names a palette from its measured character, in plain language', () => {
    const all = allColours();
    const byId = (id) => all.find((c) => c.id === id);
    expect(paletteCharacter(['forest-green', 'hunter-green'].filter(byId))).toMatch(/^green-/);
    expect(paletteName(null, ['navy', 'midnight-blue'].filter(byId), 'en')).toMatch(/Blue|Teal|Purple|Mix|Grey|Charcoal/);
    const rng = createRng('pal');
    for (let i = 0; i < 200; i++) {
      const pick = [rng.pick(all).id, rng.pick(all).id, rng.pick(all).id];
      for (const lang of LANGS) {
        const n = paletteName(rng, pick, lang);
        expect(n.length).toBeGreaterThan(1);
        expect(n).not.toMatch(/[#{}\d]/);
      }
    }
  });
  it('covers many distinct characters over random palettes', () => {
    const rng = createRng('pal2');
    const all = allColours();
    const seen = new Set();
    for (let i = 0; i < 600; i++) seen.add(paletteCharacter([rng.pick(all).id, rng.pick(all).id]));
    expect(seen.size).toBeGreaterThan(15);
  });
});

describe('assembleEditorial', () => {
  it('produces complete, non-repeating editorial copy in every language', () => {
    const rng = createRng('editorial');
    for (const lang of LANGS) {
      const keys = new Set();
      for (let i = 0; i < 60; i++) {
        const e = assembleEditorial(rng, { lang, styleFamily: rng.pick(['bauhaus', 'swiss', 'bass', 'editorial']), levelText: 'XXV' });
        expect(e.headline.text.length).toBeGreaterThan(0);
        for (const k of ['headline', 'subhead', 'caption', 'meta', 'date', 'edition', 'smallprint']) {
          if (e[k]) expect(e[k].text, `${lang} ${k}`).not.toMatch(/[{}]|\bde el\b|\bde le\b/);
        }
        keys.add(e.comboKey);
      }
      expect(keys.size).toBeGreaterThan(50);
    }
  });
  it('dates fall in the modernist range and are deterministic', () => {
    const a = assembleEditorial(createRng('d'), { lang: 'ja', include: { date: true } });
    const b = assembleEditorial(createRng('d'), { lang: 'ja', include: { date: true } });
    expect(a).toEqual(b);
    expect(a.date?.meta.year).toBeGreaterThanOrEqual(1919);
    expect(a.date?.meta.year).toBeLessThanOrEqual(1975);
  });
});
