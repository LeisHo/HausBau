// @ts-check
// Bridges the text module into the poster planner: real font measurement, level numerals,
// colour display, and the copy/editorial hook planPoster() accepts.

import { setTextMeasure } from '../composition/typeset.js';
import { getColour } from '../colour/colourIndex.js';
import { measureText } from './fonts.js';
import { chooseNumberFormat, formatLevelNumber } from './numerals.js';
import { colourDisplay } from './i18n.js';
import { assembleFinePrint, assembleEditorial, primarySecondaryText, paletteName } from './copy.js';

let wired = false;
/** Register real font metrics with the typesetter (idempotent). */
export function wireTextMeasure() {
  if (wired) return;
  setTextMeasure((text, fontId, size, o) => measureText(text, fontId, size, o));
  wired = true;
}

/** planPoster `text` option: level numeral and colour display. */
export const posterTextFns = {
  levelText: (rng, level, lang) => {
    const format = chooseNumberFormat(rng, level, lang, { maxChars: 18 });
    return { text: formatLevelNumber(level, format, lang), format };
  },
  colourText: (rng, colourId, lang) => colourDisplay(rng, colourId, lang, getColour),
};

/**
 * planPoster `copy` option (Rev04). Primary/secondary text per 3.5, fine print per 3.6, optional editorial decoration.
 * Hook call: (rng, { lang, level, styleId, targetName, targetDisplay?, paletteColourIds?, levelText?, maxLines?, measure? }).
 * @param {{ maxLines?:number, measure?:(t:string)=>number, requiredMechanics?:string[], newMechanics?:string[], newMechanic?:string|null, device?:'desktop'|'touch'|'mouse',
 *   recentCopy?:string[], recentEditorial?:string[], sessionSeed?:string, editorial?:boolean, mustInclude?:string[] }} ctx
 */
export function makeCopyHook(ctx = {}) {
  return (rng, args) => {
    const { lang, level, styleId } = args;
    const targetDisplay = args.targetDisplay ?? (args.targetName ? (typeof args.targetName === 'string' ? { mode: 'name', text: args.targetName } : args.targetName) : null);
    const pName = args.paletteColourIds && args.paletteColourIds.length ? paletteName(rng, args.paletteColourIds, lang) : null;
    const news = ctx.newMechanics ?? (ctx.newMechanic ? [ctx.newMechanic] : []);
    const ps = primarySecondaryText(rng.fork('ps'), {
      level, lang, targetDisplay, levelText: args.levelText ?? String(level), newMechanic: news[0] ?? null, paletteName: pName,
    });
    const fine = assembleFinePrint(rng.fork('fine'), {
      level, lang, device: ctx.device, newMechanics: news, requiredMechanics: ctx.requiredMechanics, mustInclude: ctx.mustInclude,
      targetDisplay, paletteDisplay: pName, maxLines: args.maxLines ?? ctx.maxLines, recent: ctx.recentCopy, sessionSeed: ctx.sessionSeed, measure: args.measure ?? ctx.measure,
    });
    const ed = ctx.editorial ? assembleEditorial(rng.fork('editorial'), { lang, styleFamily: styleId, level, levelText: String(level), recent: ctx.recentEditorial ?? [] }) : null;
    const meta = ed ? [ed.meta, ed.date, ed.edition].filter(Boolean).map((m) => ({ role: 'meta', text: m.text ?? m })) : [];
    return {
      primaryText: ps.primary,
      secondary: ps.secondary ? { role: ps.secondary.kind, text: ps.secondary.text } : undefined,
      tertiary: undefined,
      fine: { text: fine.text, lines: fine.lines, mandatorySetIds: fine.mandatorySetIds, overflow: fine.overflow },
      meta,
      paletteName: pName,
      copyKeys: { game: fine.comboKey, editorial: ed?.comboKey },
      copy: fine, editorial: ed,
    };
  };
}
