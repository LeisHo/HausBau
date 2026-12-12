import { generateLevel } from '../src/level/generator.js';
import { simulateLevel, startTransforms, solidInputs } from '../src/rules/judge.js';
const L = Number(process.argv[2]);
const d = generateLevel(process.argv[3] || 'a1b2c3d4e5f60718293a4b5c6d7e8f90', L, { validate: false });
const st = startTransforms(d);
const sol = { ...st, ...d.solution.transforms };
const m = d.meta; console.log('meta', JSON.stringify(m), 'ball', d.ball);
for (const dx of [0, -5, 5, -10, 10]) {
  const t = structuredClone(sol);
  for (const s of d.solution.steps) t[s.objectId].x += dx;
  const r = simulateLevel(d, { transforms: t, record: true });
  console.log(dx, r.judgement.reason, r.result.ball.x.toFixed(1), r.result.ball.y.toFixed(1));
}
const solids = solidInputs(d, sol);
const near = solids.filter((s) => s.kind === 'region' || Math.abs((s.origin?.x ?? 0) - d.ball.x) < 60);
console.log(JSON.stringify(near.map((s) => s.kind === 'region' ? { id: s.id, polys: s.polygons.map((p) => p[0].map(([x, y]) => [Math.round(x), Math.round(y)])) } : { id: s.id, o: s.origin })).slice(0, 1500));
