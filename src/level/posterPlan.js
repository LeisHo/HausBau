// @ts-check
// Poster-level plan: style + palette + typography inputs + composition, deterministic per (session seed, level).
// Puzzle placement (route/objects/solver) is layered on later; see working/agent-notes/generator.md.
import { createRng, deriveSeed } from '../core/rng.js';
import { chooseStyle } from '../style/styles.js';
import { generatePalette, recipeCandidates } from '../colour/palette.js';
import { getColour } from '../colour/colourIndex.js';
import { compose, defaultNeeds } from '../composition/composer.js';
import { difficultyFor, GENERATION } from './difficulty.js';

/**
 * @param {{ sessionSeed:string, level:number, orientation?:'landscape'|'portrait', lang?:string,
 *           history?:{strategies?:string[][], styles?:string[], borders?:string[]},
 *           copy?:(rng:any, ctx:{lang:string, level:number, styleId:string, targetName:string}) => {secondary?:any, tertiary?:any, fine?:any, meta?:any[]},
 *           text?:{ levelText?:(rng:any, level:number, lang:string)=>{text:string, format?:string}, colourText?:(rng:any, colourId:string, lang:string)=>{text:string, mode?:string} },
 *           fontsAvailable?:string[], maxAttempts?:number }} opts
 */
export function planPoster(opts) {
  const seed = deriveSeed(opts.sessionSeed, 'level', String(opts.level));
  const rng = createRng(seed);
  const orientation = opts.orientation ?? 'landscape';
  const poster = { ...GENERATION.poster[orientation] };
  const diff = difficultyFor(opts.level);
  const lang = opts.lang ?? 'en';
  const history = opts.history ?? {};
  const attempts = opts.maxAttempts ?? 4;

  for (let a = 0; a < attempts; a++) {
    const r = rng.fork(`attempt${a}`);
    const style = chooseStyle(r.fork('style'), { recent: history.styles ?? [], fontsAvailable: opts.fontsAvailable });
    const palette = makePalette(r.fork('palette'), style, diff);
    if (!palette) continue;
    const targetName = getColour(palette.target ?? palette.accent ?? palette.ink).name?.[lang] ?? palette.target ?? '';
    const extra = opts.copy ? opts.copy(r.fork('copy'), { lang, level: opts.level, styleId: style.familyId, targetName }) : {};
    const texts = {
      lang, fontId: style.fontId,
      colour: (opts.text?.colourText ?? defaultColourText)(r.fork('colourtext'), palette.target ?? palette.accent ?? palette.ink, lang),
      level: (opts.text?.levelText ?? defaultLevelText)(r.fork('numfmt'), opts.level, lang),
      ...extra,
    };
    const composition = compose(r.fork('compose'), {
      poster, style, palette, texts,
      gameplay: defaultNeeds(poster, { objectDensity: Math.min(0.9, 0.25 + diff.params.objects * 0.07) }),
      history: { strategies: history.strategies, borders: history.borders },
      candidates: GENERATION.composition.candidates,
    });
    if (!composition) continue;
    return { seed, level: opts.level, poster, style, palette, difficulty: diff, texts, composition, attempts: a + 1 };
  }
  return null;
}

/** Fallbacks when the text module is not wired in: colour name, arabic numeral. */
const defaultColourText = (rng, id, lang) => ({ text: getColour(id).name?.[lang] ?? getColour(id).name?.en ?? id, mode: 'name' });
const defaultLevelText = (rng, level) => ({ text: String(level), format: 'arabic' });

/** Palette with a target colour (made by mixing ingredients), sized by the difficulty's colour count. */
function makePalette(rng, style, diff) {
  const k = Math.max(2, diff.params.recipeIngredients || 2);
  const decoys = diff.params.decoys;
  const activeCount = Math.max(3, Math.min(5, k + 1 + decoys + (diff.params.activeColours > k ? 1 : 0)));
  const recipes = recipeCandidates(rng.fork('recipes'), { ingredientCount: k, count: 6 });
  const strategies = rng.shuffle(style.paletteStrategies.slice());
  for (const rc of recipes) {
    for (const strategy of [...strategies.slice(0, 2), undefined]) {
      let p;
      try {
        p = generatePalette(rng.fork(`p-${rc.key}-${strategy ?? 'any'}`), { activeCount, strategy, targetId: rc.targetId, ingredientIds: rc.mix, attempts: 18 });
      } catch { p = null; }
      if (p) return { ...p, recipe: rc };
    }
  }
  return null;
}
