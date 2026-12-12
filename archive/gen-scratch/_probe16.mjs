import { generateLevel } from '../src/level/generator.js';
import { classifySet } from '../src/rules/judge.js';
const d = generateLevel('a1b2c3d4e5f60718293a4b5c6d7e8f90', Number(process.argv[2]), { validate: false });
const g = d.colours.geometry; console.log(g, d.target.colourIds, d.target.recipes.map((r) => r.mix));
for (let m = 1; m < 1 << g.length; m++) { const s = g.filter((_, k) => m & (1 << k)); console.log(s.join('+'), classifySet(d, s)); }
