// Lead-only helper: append text before a marker (or at end) in a doc. Usage: node scripts/log-append.mjs <file> <textfile> [marker]
import fs from 'node:fs';
const [file, textFile, marker] = process.argv.slice(2);
const add = fs.readFileSync(textFile, 'utf8');
let s = fs.readFileSync(file, 'utf8');
if (marker && s.includes(marker)) s = s.replace(marker, add + marker);
else s += add;
fs.writeFileSync(file, s);
