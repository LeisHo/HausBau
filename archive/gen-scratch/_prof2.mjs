import { generateLevel } from '../src/level/generator.js';
import { validateLevel } from '../src/level/validator.js';
import { createRng } from '../src/core/rng.js';
for (const L of process.argv[2].split(',').map(Number)) {
  const d = generateLevel('a1b2c3d4e5f60718293a4b5c6d7e8f90', L, { validate: false });
  const v = validateLevel(d, { rng: createRng('0123456789abcdef0123456789abcdef') });
  console.log(L, v.ok, v.reasons, v.ms, JSON.stringify(v.phaseMs), 'runs', v.physicsRuns, 'orc', v.oracleRuns);
}
