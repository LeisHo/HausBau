// @ts-check
// Bridges the text module into the poster planner: real font measurement, level numerals,
// colour display, and the copy/editorial hook planPoster() accepts.

import { setTextMeasure } from '../composition/typeset.js';
import { getColour } from '../colour/colourIndex.js';
import { measureText } from './fonts.js';
import { chooseNumberFormat, formatLevelNumber } from './numerals.js';
import { colourDisplay } from './i18n.js';
import { assembleCopy, assembleEditorial } from './copy.js';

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
 * planPoster `copy` option. Gameplay copy (objective/instruction) plus editorial furniture.
 * @param {{ mechanics?:string[], newMechanics?:string[], tier?:number, device?:'desktop'|'touch',
 *           familiarity?:Record<string,number>, recentCopy?:string[], recentEditorial?:string[] }} ctx
 */
export function makeCopyHook(ctx = {}) {
  return (rng, { lang, level, styleId, targetName }) => {
    const copy = assembleCopy(rng.fork('game'), {
      mechanics: ctx.mechanics ?? [], newMechanics: ctx.newMechanics ?? [], tier: ctx.tier ?? 0,
      lang, device: ctx.device ?? 'desktop', familiarity: ctx.familiarity ?? {}, recent: ctx.recentCopy ?? [],
      targetDisplay: targetName, levelText: String(level), level,
    });
    const ed = assembleEditorial(rng.fork('editorial'), {
      lang, styleFamily: styleId, level, levelText: String(level), recent: ctx.recentEditorial ?? [],
    });
    const instruction = copy.instruction ?? copy.objective;
    const meta = [ed.meta, ed.date, ed.edition].filter(Boolean).map((m) => ({ role: 'meta', text: m.text ?? m }));
    return {
      secondary: ed.headline ? { role: 'title', text: ed.headline.text ?? ed.headline } : undefined,
      tertiary: instruction ? { role: 'instruction', text: instruction.text } : undefined,
      fine: copy.fine ? { text: copy.fine.text } : ed.smallprint ? { text: ed.smallprint.text ?? ed.smallprint } : undefined,
      meta,
      copyKeys: { game: copy.comboKey, editorial: ed.comboKey },
      copy, editorial: ed,
    };
  };
}
