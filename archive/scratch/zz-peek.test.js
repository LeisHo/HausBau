import { it } from 'vitest';
import { planPoster } from '../src/level/posterPlan.js';
import { wireTextMeasure, posterTextFns, makeCopyHook } from '../src/text/posterText.js';
it('peek', () => { wireTextMeasure(); for (const lang of ['en','ja']) { const p = planPoster({ sessionSeed:'feedc0de', level: 23, lang, text: posterTextFns, copy: makeCopyHook({mechanics:['drag','mix'],tier:1}) });
 const { copy, editorial, copyKeys, ...rest } = p.texts; console.log(JSON.stringify(rest, null, 1)); } });
