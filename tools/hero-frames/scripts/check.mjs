// Verifies the generated hero frames against docs/production.md section 2. Exits non-zero on any failure.
import sharp from 'sharp';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { outFrames, SETS, frameName, buildManifest } from './common.mjs';

const errors = [];
const fail = (m) => errors.push(m);
const MB = 1048576;

const manifestPath = resolve(outFrames, 'manifest.json');
if (!existsSync(manifestPath)) fail('manifest.json missing');
else {
  const got = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (JSON.stringify(got) !== JSON.stringify(buildManifest())) fail('manifest.json does not match the expected manifest');
  const ch = got.chapters ?? [];
  const ids = ['hero', 'ingest', 'chunk', 'retrieve', 'answer', 'publish'];
  if (ch.map((c) => c.id).join() !== ids.join()) fail('chapter ids/order wrong');
  for (let i = 0; i < ch.length; i++) {
    if (i > 0 && ch[i].from !== ch[i - 1].to) fail(`chapter ${ch[i].id} does not start where ${ch[i - 1].id} ends`);
  }
  if (ch[0]?.from !== 0 || ch[ch.length - 1]?.to !== 1) fail('chapters must cover 0..1');
}

for (const [name, spec] of Object.entries(SETS)) {
  const dir = resolve(outFrames, name);
  if (!existsSync(dir)) {
    fail(`${name}/ missing`);
    continue;
  }
  const files = readdirSync(dir).filter((f) => f.endsWith('.webp')).sort();
  if (files.length !== spec.count) fail(`${name}: expected ${spec.count} frames, found ${files.length}`);
  let total = 0;
  for (let i = 1; i <= spec.count; i++) {
    const f = resolve(dir, frameName(i));
    if (!existsSync(f)) {
      fail(`${name}: ${frameName(i)} missing`);
      continue;
    }
    total += statSync(f).size;
    if (i === 1 || i === spec.count || i % 30 === 0) {
      const m = await sharp(f).metadata();
      if (m.format !== 'webp' || m.width !== spec.width || m.height !== spec.height) fail(`${name}: ${frameName(i)} is ${m.format} ${m.width}x${m.height}, expected webp ${spec.width}x${spec.height}`);
    }
  }
  const mb = total / MB;
  const budget = spec.budgetBytes / MB;
  console.log(`${name}: ${files.length} frames, ${mb.toFixed(2)} MB (budget ${budget} MB), avg ${(total / files.length / 1024).toFixed(1)} KB`);
  if (total > spec.budgetBytes) fail(`${name}: ${mb.toFixed(2)} MB exceeds the ${budget} MB budget`);
}

for (const p of ['poster.webp', 'poster-mobile.webp']) {
  const f = resolve(outFrames, p);
  if (!existsSync(f)) fail(`${p} missing`);
  else {
    const kb = statSync(f).size / 1024;
    console.log(`${p}: ${kb.toFixed(1)} KB`);
    if (kb > 80) fail(`${p} is ${kb.toFixed(0)} KB, should be tiny (< 80 KB)`);
  }
}

if (errors.length) {
  console.error('\nCHECK FAILED');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log('\nCHECK OK');