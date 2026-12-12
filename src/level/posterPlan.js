// @ts-check
// Poster-level plan: style + palette + typography inputs + composition, deterministic per (session seed, level).
// The generator passes a pre-built palette and text tiers; without them a default target palette is made.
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
 *           fontsAvailable?:string[], maxAttempts?:number, rng?:any,
 *           palette?:(rng:any, style:any)=>any, textsFor?:(rng:any, ctx:{style:any, palette:any})=>any,
 *           gameplay?:any, candidates?:number }} opts
 */
export function planPoster(opts) {
  const seed = deriveSeed(opts.sessionSeed, 'level', String(opts.level));
  const rng = opts.rng ?? createRng(seed);
  const orientation = opts.orientation ?? 'landscape';
  const poster = { ...GENERATION.poster[orientation] };
  const diff = difficultyFor(opts.level);
  const lang = opts.lang ?? 'en';
  const history = opts.history ?? {};
  const attempts = opts.maxAttempts ?? 4;

  for (let a = 0; a < attempts; a++) {
    const r = rng.fork(`attempt${a}`);
    const style = chooseStyle(r.fork('style'), { recent: history.styles ?? [], fontsAvailable: opts.fontsAvailable });
    const palette = opts.palette ? opts.palette(r.fork('palette'), style) : makePalette(r.fork('palette'), style);
    if (!palette) continue;
    const shownId = palette.target ?? palette.accent ?? palette.ink;
    const targetName = getColour(shownId).name?.[lang] ?? shownId ?? '';
    let texts;
    if (opts.textsFor) texts = opts.textsFor(r.fork('texts'), { style, palette });
    else {
      const extra = opts.copy ? opts.copy(r.fork('copy'), { lang, level: opts.level, styleId: style.familyId, targetName }) : {};
      texts = {
        lang, fontId: style.fontId,
        colour: (opts.text?.colourText ?? defaultColourText)(r.fork('colourtext'), shownId, lang),
        level: (opts.text?.levelText ?? defaultLevelText)(r.fork('numfmt'), opts.level, lang),
        ...extra,
      };
    }
    if (!texts) continue;
    texts.fontId = texts.fontId ?? style.fontId;
    const composition = compose(r.fork('compose'), {
      poster, style, palette, texts,
      gameplay: defaultNeeds(poster, { objectDensity: Math.min(0.9, 0.25 + diff.params.objects * 0.07), ...(opts.gameplay || {}) }),
      history: { strategies: history.strategies, borders: history.borders },
      candidates: opts.candidates ?? GENERATION.composition.candidates,
      ...(opts.version >= 1 ? { version: opts.version } : {}),
    });
    if (!composition) continue;
    return { seed, level: opts.level, poster, style, palette, difficulty: diff, texts, composition, attempts: a + 1 };
  }
  return null;
}

/** Fallbacks when the text module is not wired in: colour name, arabic numeral. */
const defaultColourText = (rng, id, lang) => ({ text: getColour(id).name?.[lang] ?? getColour(id).name?.en ?? id, mode: 'name' });
const defaultLevelText = (rng, level) => ({ text: String(level), format: 'arabic' });

/** Default palette: a two-ingredient target recipe plus one decor colour. */
function makePalette(rng, style) {
  const recipes = recipeCandidates(rng.fork('recipes'), { ingredientCount: 2, count: 6 });
  const strategies = rng.shuffle(style.paletteStrategies.slice());
  for (const rc of recipes) {
    for (const strategy of [...strategies.slice(0, 2), undefined]) {
      let p;
      try {
        p = generatePalette(rng.fork(`p-${rc.key}-${strategy ?? 'any'}`), { activeCount: 3, strategy, targetId: rc.targetId, ingredientIds: rc.mix, attempts: 18 });
      } catch { p = null; }
      if (p) return { ...p, recipe: rc };
    }
  }
  return null;
}
