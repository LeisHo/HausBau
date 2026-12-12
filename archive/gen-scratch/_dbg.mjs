import { generateLevel } from '../src/level/_dbg_generator.js';
const L = Number(process.argv[2]);
try { const d = generateLevel(process.argv[3] || 'a1b2c3d4e5f60718293a4b5c6d7e8f90', L, { maxAttempts: Number(process.argv[4] || 4) }); console.log('ok', d.validation.ms, d.validation.checks); } catch (e) { console.log(e.message.slice(0, 300)); }
console.log(globalThis.__nulls);
