import { generateLevel } from '../src/level/generator.js';
const seed = process.argv[2] || 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const levels = (process.argv[3] || '0,1,2,3,5').split(',').map(Number);
const orient = process.argv[4] || 'landscape';
for (const L of levels) {
  const t = Date.now();
  try {
    const d = generateLevel(seed, L, { orientation: orient });
    console.log(L, d.spec.family, 'ok', Date.now() - t, 'ms', 'att', d.validation.attempts, 'runs', d.validation.physicsRuns, 'orc', d.validation.oracleRuns, 'vms', d.validation.ms, 'rob', d.validation.robustness, JSON.stringify(d.validation.checks).slice(0, 160));
  } catch (e) { console.log(L, 'FAIL', Date.now() - t, 'ms', e.message.slice(0, 600)); }
}
