import sharp from 'sharp';
import { readdirSync } from 'node:fs';
const dir = process.argv[2]; const out = process.argv[3]; const cols = Number(process.argv[4]||2); const tw = Number(process.argv[5]||800);
const files = readdirSync(dir).filter(f=>f.endsWith('.png')).sort().filter(f=>!process.argv[6] || process.argv[6].split(',').some(k=>f.includes(k)));
const comp=[]; let th=0;
for (let i=0;i<files.length;i++){ const m = await sharp(dir+'/'+files[i]).resize(tw).toBuffer({resolveWithObject:true}); th=m.info.height; comp.push({input:m.data,left:(i%cols)*(tw+4),top:Math.floor(i/cols)*(th+4)}); }
const rows=Math.ceil(files.length/cols);
await sharp({create:{width:cols*(tw+4),height:rows*(th+4),channels:3,background:'#222'}}).composite(comp).png().toFile(out);
console.log(files.join(' '));
