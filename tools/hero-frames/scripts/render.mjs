// Renders the hero frame sequence: headless Chromium (software WebGL) -> PNG -> WebP within the size budgets.
import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, statSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildScene } from './build-scene.mjs';
import { root, outFrames, SETS, frameName, progressOf, buildManifest } from './common.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const WORKERS = Number(opt('workers', '8'));
const onlySet = opt('set', null);
const shots = opt('shots', null); // "0.1,0.5": render only these progresses to out/shots (no encoding)
const preview = flag('preview');
const encodeOnly = flag('encode-only');
const setNames = onlySet ? [onlySet] : ['desktop', 'mobile'];

const LAUNCH_ARGS = [
  '--use-angle=swiftshader',
  '--use-gl=angle',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--enable-webgl',
  '--disable-gpu-vsync',
];

async function renderJobs(setName, jobs) {
  // jobs: [{ p, file }]
  const { width, height } = SETS[setName];
  const queue = [...jobs];
  let done = 0;
  const t0 = Date.now();
  const workers = Math.min(WORKERS, jobs.length);
  let info = null;
  const run = async (wi) => {
    const browser = await chromium.launch({ args: LAUNCH_ARGS });
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', (e) => console.error('[page error]', e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') console.error('[console]', m.text());
    });
    await page.goto(pathToFileURL(resolve(root, 'dist/index.html')).href);
    await page.waitForFunction('window.sceneReady === true', null, { timeout: 120000 });
    if (wi === 0) info = await page.evaluate('window.glInfo');
    for (;;) {
      const job = queue.shift();
      if (!job) break;
      const dataUrl = await page.evaluate(
        ([p, w, h]) => {
          window.renderFrame(p, w, h);
          return document.getElementById('c').toDataURL('image/png');
        },
        [job.p, width, height],
      );
      writeFileSync(job.file, Buffer.from(dataUrl.split(',')[1], 'base64'));
      done++;
      if (done % 10 === 0 || done === jobs.length) {
        const el = (Date.now() - t0) / 1000;
        console.log(`  ${setName}: ${done}/${jobs.length} frames, ${el.toFixed(0)}s elapsed, ~${((el / done) * (jobs.length - done)).toFixed(0)}s left`);
      }
    }
    await browser.close();
  };
  await Promise.all(Array.from({ length: workers }, (_, i) => run(i)));
  return { info, seconds: (Date.now() - t0) / 1000 };
}

async function encodeSet(setName) {
  const { count, width, height, budgetBytes } = SETS[setName];
  const pngDir = resolve(root, 'out/png', setName);
  const dest = resolve(outFrames, setName);
  mkdirSync(dest, { recursive: true });
  const target = budgetBytes * 0.94;
  const encodeOne = (buf, q) => sharp(buf).webp({ quality: q, effort: 4, smartSubsample: true, alphaQuality: 100 }).toBuffer();
  // estimate total size per quality on a sample of frames
  const sample = [];
  for (let i = 1; i <= count; i += Math.max(1, Math.floor(count / 12))) sample.push(i);
  const sizeAt = async (q) => {
    let s = 0;
    for (const i of sample) s += (await encodeOne(readFileSync(resolve(pngDir, frameName(i).replace('.webp', '.png'))), q)).length;
    return (s / sample.length) * count;
  };
  let lo = 20;
  let hi = 89; // cap at q88 (1080p frames; still searched down to fit the budget): the static dither keeps the light gradients band-free, and the set stays well under budget
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if ((await sizeAt(mid)) <= target) lo = mid;
    else hi = mid;
  }
  let q = lo;
  for (;;) {
    let total = 0;
    for (let i = 1; i <= count; i++) {
      const buf = await encodeOne(readFileSync(resolve(pngDir, frameName(i).replace('.webp', '.png'))), q);
      writeFileSync(resolve(dest, frameName(i)), buf);
      total += buf.length;
    }
    console.log(`  ${setName}: quality ${q} -> ${(total / 1048576).toFixed(2)} MB (budget ${(budgetBytes / 1048576).toFixed(0)} MB), avg ${(total / count / 1024).toFixed(1)} KB/frame`);
    if (total <= budgetBytes * 0.97 || q <= 15) break;
    q -= 2;
  }
  // poster from first frame
  const first = readFileSync(resolve(pngDir, 'frame-0001.png'));
  const pw = setName === 'desktop' ? 960 : 400;
  const poster = await sharp(first).resize({ width: pw }).webp({ quality: 62, effort: 5, smartSubsample: true }).toBuffer();
  writeFileSync(resolve(outFrames, setName === 'desktop' ? 'poster.webp' : 'poster-mobile.webp'), poster);
  console.log(`  ${setName}: poster ${(poster.length / 1024).toFixed(1)} KB`);
}

async function contactSheet(setName, items, cols, thumbW) {
  const { width, height } = SETS[setName];
  const thumbH = Math.round((thumbW * height) / width);
  const rows = Math.ceil(items.length / cols);
  const gap = 6;
  const comp = [];
  for (let k = 0; k < items.length; k++) {
    const input = await sharp(items[k].file).resize(thumbW, thumbH).toBuffer();
    const x = (k % cols) * (thumbW + gap);
    const y = Math.floor(k / cols) * (thumbH + gap);
    comp.push({ input, left: x, top: y });
    const svg = Buffer.from(`<svg width="${thumbW}" height="22" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="22" fill="rgba(0,0,0,0.55)"/><text x="6" y="16" font-family="monospace" font-size="13" fill="#fff">p=${items[k].p.toFixed(3)}</text></svg>`);
    comp.push({ input: svg, left: x, top: y });
  }
  return sharp({ create: { width: cols * (thumbW + gap), height: rows * (thumbH + gap), channels: 3, background: '#000' } }).composite(comp);
}

await buildScene();
const startAll = Date.now();

if (shots) {
  const ps = shots.split(',').map(Number);
  for (const s of setNames) {
    const dir = resolve(root, 'out/shots', s);
    mkdirSync(dir, { recursive: true });
    const jobs = ps.map((p) => ({ p, file: resolve(dir, `p${p.toFixed(3)}.png`) }));
    const r = await renderJobs(s, jobs);
    console.log(`${s}: ${jobs.length} shots in ${r.seconds.toFixed(1)}s; WebGL: ${JSON.stringify(r.info)}`);
  }
} else if (preview) {
  const P = [0, 0.04, 0.09, 0.14, 0.2, 0.26, 0.31, 0.36, 0.42, 0.48, 0.53, 0.58, 0.63, 0.67, 0.71, 0.76, 0.81, 0.86, 0.9, 0.93, 0.96, 0.98, 0.995, 1];
  for (const s of setNames) {
    const dir = resolve(root, 'out/preview', s);
    mkdirSync(dir, { recursive: true });
    const jobs = P.map((p) => ({ p, file: resolve(dir, `p${p.toFixed(3)}.png`) }));
    const r = await renderJobs(s, jobs);
    console.log(`${s}: preview ${jobs.length} frames in ${r.seconds.toFixed(1)}s; WebGL: ${JSON.stringify(r.info)}`);
    const sheet = await contactSheet(s, jobs.map((j) => ({ file: j.file, p: j.p })), s === 'desktop' ? 4 : 8, s === 'desktop' ? 400 : 190);
    await sheet.png().toFile(resolve(root, 'out', s === 'desktop' ? 'contact-sheet.png' : 'contact-sheet-mobile.png'));
  }
} else {
  for (const s of setNames) {
    const { count } = SETS[s];
    const dir = resolve(root, 'out/png', s);
    if (!encodeOnly) {
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      const jobs = Array.from({ length: count }, (_, k) => ({ p: progressOf(k + 1, count), file: resolve(dir, `frame-${String(k + 1).padStart(4, '0')}.png`) }));
      const r = await renderJobs(s, jobs);
      console.log(`${s}: rendered ${count} frames in ${(r.seconds / 60).toFixed(1)} min; WebGL: ${JSON.stringify(r.info)}`);
    }
    await encodeSet(s);
  }
  mkdirSync(outFrames, { recursive: true });
  writeFileSync(resolve(outFrames, 'manifest.json'), JSON.stringify(buildManifest(), null, 2) + '\n');
  console.log('manifest.json written');
}
console.log(`total ${((Date.now() - startAll) / 60000).toFixed(1)} min`);