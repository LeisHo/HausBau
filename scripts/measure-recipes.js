// @ts-check
// Measures how many valid recipes the colour index supports. Usage: node scripts/measure-recipes.js [samples3]
import { allColours } from '../src/colour/colourIndex.js';
import { mixIds, SNAP_DELTA_E } from '../src/colour/mixing.js';
import { checkRecipe, defaultIngredientPool } from '../src/colour/palette.js';
import { createRng } from '../src/core/rng.js';

const samples3 = Number(process.argv[2] || 20000);
const all = allColours().map((c) => c.id);
const pool = defaultIngredientPool();
const t0 = Date.now();

let pairsAll = 0, snappedAll = 0;
for (let i = 0; i < all.length; i++)
  for (let j = i + 1; j < all.length; j++) {
    pairsAll++;
    if (mixIds([all[i], all[j]]).snappedId) snappedAll++;
  }

let pairsPool = 0, valid2 = 0, validDiff = 0;
const targets2 = new Set();
for (let i = 0; i < pool.length; i++)
  for (let j = i + 1; j < pool.length; j++) {
    pairsPool++;
    const r = checkRecipe([pool[i], pool[j]], []);
    if (r) { valid2++; targets2.add(r.targetId); }
    if (checkRecipe([pool[i]], [pool[j]])) validDiff++;
    if (checkRecipe([pool[j]], [pool[i]])) validDiff++;
  }

const rng = createRng('5eed00000000000000000000000c0102');
let tried3 = 0, valid3 = 0;
const targets3 = new Set();
const seen = new Set();
while (tried3 < samples3) {
  const pick = new Set();
  while (pick.size < 3) pick.add(rng.pick(pool));
  const ids = [...pick].sort();
  const key = ids.join('+');
  if (seen.has(key)) continue;
  seen.add(key);
  tried3++;
  const r = checkRecipe(ids, []);
  if (r) { valid3++; targets3.add(r.targetId); }
}
const triplesTotal = (pool.length * (pool.length - 1) * (pool.length - 2)) / 6;

console.log(JSON.stringify({
  indexSize: all.length,
  ingredientPoolSize: pool.length,
  snapDeltaE: SNAP_DELTA_E,
  twoColourMixes: { pairs: pairsAll, snapped: snappedAll, snapRate: +(snappedAll / pairsAll).toFixed(3) },
  twoIngredientRecipes: { pairs: pairsPool, valid: valid2, distinctTargets: targets2.size },
  mixPlusDifferenceRecipes: { orderedPairs: pairsPool * 2, valid: validDiff },
  threeIngredientRecipes: {
    sampled: tried3, valid: valid3, validRate: +(valid3 / tried3).toFixed(3),
    estimatedTotal: Math.round((valid3 / tried3) * triplesTotal), triplesTotal, distinctTargetsInSample: targets3.size,
  },
  ms: Date.now() - t0,
}, null, 2));
