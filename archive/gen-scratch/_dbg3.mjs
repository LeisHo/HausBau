import RECIPES from '../src/data/recipes.json' with { type: 'json' };
import { simulateLevel } from '../src/rules/judge.js';
const [A, B, T] = RECIPES.pairs[0];
const rect = (w, h) => ({ type: 'polygon', points: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] });
const obj = (id, colourId, w, h, x, y, rot = 0) => ({ id, kind: 'shape', colourId, shape: rect(w, h), x, y, rot, role: 'movable' });
const lv = { schema: 2, level: 6, collisionMode: 'byColour', background: 'paper-white', poster: { width: 600, height: 400 }, frame: { x: 0, y: 0, w: 600, h: 400 }, ball: { x: 300, y: 40, r: 20 }, target: { kind: 'colour', colourIds: [T] }, objects: [obj('field', A, 600, 340, 300, 230), obj('bar', B, 70, 340, 100, 230)] };
for (const t of [0.3, 0.6, 1.0]) {
  const r = simulateLevel(lv, { actions: [{ objectId: 'bar', t, duration: 0.4, to: { x: 300, y: 230, rot: 0 } }], record: true });
  console.log(t, r.result.outcome, r.judgement.reason, r.result.ball, r.result.steps);
}
