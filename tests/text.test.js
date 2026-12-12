// @ts-check
import { describe, it, expect } from 'vitest';
import { createRng } from '../src/core/rng.js';
import {
  MORSE_DIGITS, toRoman, toBinary, toMorse, formatLevelNumber, chooseNumberFormat, visualLength, LANGUAGE_INDEPENDENT_FORMATS,
  availableFormats,
} from '../src/text/numerals.js';
import { LANGS, chooseLanguage, languageWeights, uiStrings, UI_KEYS, colourDisplay } from '../src/text/i18n.js';
import {
  assembleCopy, assembleEditorial, allComponents, libraryStats, COPY_MECHANICS, mechanicsForGame, SLOT_LIMITS, isRedundant,
  instructionStage, koParticle,
} from '../src/text/copy.js';
import VOCAB from '../src/data/vocabulary.json';

const GAME_MECHANICS = ['drag', 'mix', 'rotate', 'obstacle', 'difference', 'decoy', 'rail', 'separate', 'pivot'];
const TIERS = ['onboarding', 'beginner', 'easy', 'intermediate', 'advanced', 'expert'];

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

describe('vocabulary', () => {
  it('has the required group sizes and fields', () => {
    expect(VOCAB.groups.move.words.length).toBeGreaterThanOrEqual(30);
    expect(VOCAB.groups.mix.words.length).toBeGreaterThanOrEqual(30);
    expect(VOCAB.groups.difference.words.length).toBeGreaterThanOrEqual(10);
    for (const g of Object.values(VOCAB.groups)) {
      for (const w of g.words) {
        for (const k of ['word', 'kind', 'familiarity', 'poster', 'meaning', 'nuance']) expect(w[k]).toBeDefined();
      }
    }
    const banned = ['collect', 'absorb', 'soak up'];
    for (const w of VOCAB.groups.mix.words) expect(banned).not.toContain(w.word);
  });
});

describe('copy library', () => {
  it('meets the size targets', () => {
    const stats = libraryStats();
    for (const lang of LANGS) {
      for (const m of COPY_MECHANICS) {
        const s = stats[lang].mechanics[m];
        const min = lang === 'en' ? { objective: 12, elaboration: 10, instruction: 9, explanation: 10 } : { objective: 6, elaboration: 6, instruction: 6, explanation: 6 };
        for (const [slot, n] of Object.entries(min)) expect(s[slot], `${lang}.${m}.${slot}`).toBeGreaterThanOrEqual(n);
      }
      expect(stats[lang].fine).toBeGreaterThanOrEqual(8);
    }
  });
  it('gives every mechanic an explicit device-neutral instruction in every language', () => {
    for (const lang of LANGS) {
      for (const m of COPY_MECHANICS) {
        const ex = allComponents(lang).filter((c) => c.mechanic === m && c.slot === 'instruction' && c.explicit && c.device === 'any' && !c.req.length);
        expect(ex.length, `${lang}.${m}`).toBeGreaterThan(0);
      }
    }
  });
  it('never frames the ball as collecting colour', () => {
    const en = allComponents('en').map((c) => c.text.toLowerCase());
    for (const t of en) expect(t).not.toMatch(/collect|pick(s)? up colou?r|absorb|soak/);
  });
  it('picks Korean particles by final sound', () => {
    expect(koParticle('주홍', '을')).toBe('을');
    expect(koParticle('파랑', '이')).toBe('이');
    expect(koParticle('노랑', '으로')).toBe('으로');
    expect(koParticle('보라', '을')).toBe('를');
    expect(koParticle('#FA8072', '은')).toBe('는');
    expect(koParticle('250, 128, 114', '을')).toBe('를');
    expect(koParticle('빨강', '으로')).toBe('으로');
    expect(koParticle('파일', '으로')).toBe('로');
  });
});

/** @param {any} r */
const parts = (r) => ['objective', 'elaboration', 'instruction', 'explanation', 'fine'].filter((s) => r[s]).map((s) => [s, r[s]])
  .concat(r.extraInstructions.map((x) => ['instruction', x]));

describe('assembleCopy', () => {
  it('produces valid copy across mechanics × tiers × languages', () => {
    const rng = createRng('assemble-all');
    for (const lang of LANGS) {
      for (const tier of TIERS) {
        for (const g of GAME_MECHANICS) {
          for (const isNew of [true, false]) {
            const mechanics = g === 'drag' ? ['drag'] : ['drag', g];
            const target = rng.chance(0.5) ? { mode: 'name', text: lang === 'ko' ? '주홍' : 'vermilion' } : { mode: 'hex', text: '#FA8072' };
            const r = assembleCopy(rng, {
              mechanics, newMechanics: isNew ? [g] : [], tier, lang, device: /** @type {any} */ (rng.pick(['any', 'touch', 'pointer'])),
              familiarity: isNew ? {} : { drag: 20, [g]: 8 }, targetDisplay: target, levelText: '25',
            });
            const active = mechanicsForGame(mechanics);
            expect(r.objective.text.length).toBeGreaterThan(0);
            const ps = parts(r);
            for (const [slot, p] of ps) {
              expect(p.text.trim().length).toBeGreaterThan(0);
              expect(p.text).not.toMatch(/[{}]/);
              expect(visualLength(p.text)).toBeLessThanOrEqual(SLOT_LIMITS[slot]);
              for (const m of p.meta.mechanic === 'any' ? [] : [p.meta.mechanic]) expect(active).toContain(m);
            }
            for (let i = 0; i < ps.length; i++) {
              for (let j = i + 1; j < ps.length; j++) {
                expect(isRedundant({ ...ps[i][1], verbs: ps[i][1].meta.verbs }, { ...ps[j][1], verbs: ps[j][1].meta.verbs }, lang),
                  `${ps[i][1].text} / ${ps[j][1].text}`).toBe(false);
              }
            }
            const targetUses = ps.filter(([, p]) => p.text.includes(target.text)).length;
            expect(targetUses).toBeLessThanOrEqual(1);
            if (isNew) {
              expect(ps.some(([, p]) => p.meta.explicit && p.meta.mechanic === (g === 'mix' ? 'mix' : g)), `${lang} ${tier} new ${g}`).toBe(true);
            }
          }
        }
      }
    }
  });
  it('always explains several new mechanics explicitly', () => {
    const rng = createRng('multi-new');
    for (const lang of LANGS) {
      for (let i = 0; i < 30; i++) {
        const r = assembleCopy(rng, { mechanics: ['drag', 'rotate', 'mix', 'difference'], newMechanics: ['rotate', 'difference', 'mix'], tier: 'intermediate', lang });
        const explicit = new Set(parts(r).filter(([, p]) => p.meta.explicit).map(([, p]) => p.meta.mechanic));
        for (const m of ['rotate', 'difference', 'mix']) expect(explicit.has(m), `${lang} ${m}`).toBe(true);
      }
    }
  });
  it('follows the progressive instruction policy', () => {
    expect(instructionStage('drag', { familiarity: { drag: 0 }, tier: 'easy' })).toBe('onb');
    expect(instructionStage('drag', { familiarity: { drag: 4 }, tier: 'beginner' })).toBe('dev');
    expect(instructionStage('drag', { familiarity: { drag: 30 }, tier: 'advanced' })).toBe('adv');
    expect(instructionStage('drag', { familiarity: { drag: 30 }, tier: 'expert', level: 120 })).toBe('end');
    expect(instructionStage('drag', { familiarity: { drag: 30 }, tier: 'expert', newMechanics: ['drag'] })).toBe('onb');
    const rate = (opts) => {
      const rng = createRng('rate');
      let n = 0;
      for (let i = 0; i < 2000; i++) if (assembleCopy(rng, { mechanics: ['drag', 'rotate'], lang: 'en', ...opts }).instruction) n++;
      return n / 2000;
    };
    const early = rate({ tier: 'beginner', familiarity: { drag: 4, rotate: 4 } });
    const late = rate({ tier: 'expert', familiarity: { drag: 40, rotate: 40 }, level: 150 });
    expect(early).toBeGreaterThan(0.5);
    expect(late).toBeLessThan(0.15);
  });
  it('is deterministic by seed and avoids recent combinations', () => {
    const opts = { mechanics: ['drag', 'mix'], newMechanics: [], tier: 'easy', lang: /** @type {any} */ ('fr'), familiarity: { drag: 5, mix: 5 } };
    const a = assembleCopy(createRng('same'), opts);
    const b = assembleCopy(createRng('same'), opts);
    expect(a).toEqual(b);
    const rng = createRng('recent');
    const recent = [];
    let repeats = 0;
    for (let i = 0; i < 200; i++) {
      const r = assembleCopy(rng, { ...opts, recent: recent.slice(-20) });
      if (recent.slice(-20).includes(r.comboKey)) repeats++;
      recent.push(r.comboKey);
    }
    expect(repeats).toBe(0);
  });
  it('only uses colour-name templates with a colour name, unless marked code-safe', () => {
    const rng = createRng('codes');
    for (let i = 0; i < 400; i++) {
      const r = assembleCopy(rng, { mechanics: ['drag', 'mix'], tier: 'easy', lang: 'en', targetDisplay: { mode: 'rgb', text: '250, 128, 114' } });
      for (const [, p] of parts(r)) {
        if (p.text.includes('250, 128, 114')) {
          const c = allComponents('en').find((x) => x.id === p.meta.id);
          expect(c?.codeOk).toBe(true);
        }
      }
    }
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
