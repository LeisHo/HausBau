const fs=require('fs');let s=fs.readFileSync('src/level/generator.js','utf8').split('\n');
s=s.map((l,i)=>l.replace(/return null;/g,'{ globalThis.__nulls=(globalThis.__nulls||{}); globalThis.__nulls['+(i+1)+']=(globalThis.__nulls['+(i+1)+']||0)+1; return null; }'));
fs.writeFileSync('src/level/_dbg_generator.js',s.join('\n'));
