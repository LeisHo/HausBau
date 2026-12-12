import RECIPES from '../src/data/recipes.json' with { type: 'json' };
import { classifySet } from '../src/rules/judge.js';
import { generatePalette } from '../src/colour/palette.js';
import { createRng } from '../src/core/rng.js';
import { deltaEIds } from '../src/colour/colourIndex.js';
let stats = { pal: 0, bg: 0, guardFail: {}, ok: 0 };
for (let i = 0; i < 40; i++) {
  const [A, B, C, P1, P2, P3] = RECIPES.palettes[i * 30];
  let pal = null;
  try { pal = generatePalette(createRng('0123456789abcdef0123456789abcd' + String(i).padStart(2, '0')), { activeCount: 3, requiredIds: [A, B, C], targetId: P1, targetInActive: false, attempts: 10 }); } catch (e) { stats.err = e.message; }
  if (!pal) { stats.pal++; continue; }
  const lv = { background: pal.background, collisionMode: 'byColour', target: { colourIds: [P1, P2, P3] } };
  const ids = [A, B, C];
  const names = ['A', 'B', 'C'];
  let bad = [];
  for (let m = 1; m < 8; m++) {
    const sub = ids.filter((_, k) => m & (1 << k));
    const nm = names.filter((_, k) => m & (1 << k)).join('');
    bad.push(nm + ':' + classifySet(lv, sub, 'byColour')[0]);
  }
  const key = bad.join(' ');
  stats.guardFail[key] = (stats.guardFail[key] || 0) + 1;
}
console.log(JSON.stringify(stats, null, 1));
