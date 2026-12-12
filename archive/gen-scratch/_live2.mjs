import { generateLevel } from '../src/level/generator.js';
import { simulateLevel, startTransforms } from '../src/rules/judge.js';
const d = generateLevel(process.argv[2] || 'a1b2c3d4e5f60718293a4b5c6d7e8f90', 26, { validate: false, orientation: process.argv[3] || 'landscape' });
const id = d.requirements.liveId, { p1, p2 } = d.requirements.poses;
const solT = { ...startTransforms(d), ...d.solution.transforms };
console.log('meta', JSON.stringify(d.meta), 'frame', d.frame, 'ball', d.ball.x, d.ball.y, d.ball.r, 'p1', p1, 'p2', p2, 'sol', solT[id]);
for (const o of d.objects) console.log(o.id, o.role, o.colourId, Math.round(o.x), Math.round(o.y), (o.rot || 0).toFixed(2));
for (const tt of [null, 0.4, 0.8, 1.2, 1.6, 2.0, 3.0]) {
  const r = simulateLevel(d, { transforms: solT, actions: tt == null ? [] : [{ objectId: id, t: tt, duration: 0.45, to: p2 }], record: true });
  const tr = r.result.trace || r.result.frames || [];
  console.log(tt, r.result.outcome, r.judgement.reason, Math.round(r.result.ball.x), Math.round(r.result.ball.y), 'time', r.result.time?.toFixed?.(2), tr.length);
}
const r2 = simulateLevel(d, { transforms: { ...solT, [id]: p2 } });
console.log('static p2', r2.judgement.reason, Math.round(r2.result.ball.x), Math.round(r2.result.ball.y));
