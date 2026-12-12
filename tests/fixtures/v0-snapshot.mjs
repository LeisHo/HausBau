// Builds the ver-0 generator snapshot hashes (run once against tag deliverable-v0 behaviour).
import { createHash } from 'node:crypto';
import { generateLevel } from '../../src/level/generator.js';

export const V0_CASES = [
  { seed: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', level: 0, validate: true },
  { seed: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', level: 5, validate: true },
  { seed: '0f1e2d3c4b5a69788796a5b4c3d2e1f0', level: 21, validate: true },
  { seed: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', level: 1, validate: false },
  { seed: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', level: 3, validate: false },
  { seed: '0f1e2d3c4b5a69788796a5b4c3d2e1f0', level: 9, validate: false },
  { seed: '0f1e2d3c4b5a69788796a5b4c3d2e1f0', level: 17, validate: false },
  { seed: '5eed5eed5eed5eed5eed5eed5eed5eed', level: 20, validate: false },
  { seed: '5eed5eed5eed5eed5eed5eed5eed5eed', level: 27, validate: false },
  { seed: '5eed5eed5eed5eed5eed5eed5eed5eed', level: 33, validate: false, orientation: 'portrait' },
];

/** Hash of a level with timing-only fields and the added `version` field removed. */
export function levelHash(d) {
  const c = structuredClone(d);
  delete c.version;
  if (c.validation) { delete c.validation.ms; delete c.validation.totalMs; delete c.validation.phaseMs; }
  return createHash('sha256').update(JSON.stringify(c)).digest('hex');
}

export function v0Hashes(extra = {}) {
  return V0_CASES.map((k) => levelHash(generateLevel(k.seed, k.level, { orientation: k.orientation ?? 'landscape', validate: k.validate, version: 0, ...extra })));
}

if (process.argv[1] && process.argv[1].endsWith('v0-snapshot.mjs')) console.log(JSON.stringify(v0Hashes(), null, 1));
