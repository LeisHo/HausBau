import { generateLevel } from '../src/level/generator.js';
try { generateLevel(process.argv[2], Number(process.argv[3]), { orientation: process.argv[4], maxAttempts: 4 }); console.log('ok'); } catch (e) { console.log(e.message.slice(0, 900)); }
