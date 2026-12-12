import { generateLevel } from '../src/level/generator.js';
for (const [L, o] of [[0, 'portrait'], [1, 'landscape'], [2, 'landscape']]) {
  const d = generateLevel('a1b2c3d4e5f60718293a4b5c6d7e8f90', L, { orientation: o });
  console.log(L, o, d.fine.lines.length, d.fine.lines.map((l) => l.setId).join(','), d.fine.mandatorySetIds.join(','));
}
