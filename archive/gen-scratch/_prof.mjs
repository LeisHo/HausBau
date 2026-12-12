import { generateLevel } from '../src/level/generator.js';
import { channelExists, startTransforms, simulateLevel } from '../src/rules/judge.js';
import { createLevelState } from '../src/game/levelState.js';
const d = generateLevel('a1b2c3d4e5f60718293a4b5c6d7e8f90', 6, { validate: false });
const st = startTransforms(d);
console.log('objects', d.objects.length);
let t = performance.now();
for (let i = 0; i < 50; i++) channelExists(d, st, { clearance: 0.85 });
console.log('oracle ms', ((performance.now() - t) / 50).toFixed(2));
t = performance.now();
for (let i = 0; i < 50; i++) channelExists(d, st, { clearance: 0.85, mode: 'allSolid' });
console.log('oracle allSolid ms', ((performance.now() - t) / 50).toFixed(2));
t = performance.now();
for (let i = 0; i < 20; i++) { const s = createLevelState(d); const o = d.objects[1]; s.begin('move', [o.id]); s.constrain(o.id, o.x + 1100, o.y, 0); s.commit(); }
console.log('drag ms', ((performance.now() - t) / 20).toFixed(2));
t = performance.now();
for (let i = 0; i < 10; i++) simulateLevel(d, {});
console.log('sim ms', ((performance.now() - t) / 10).toFixed(2));
