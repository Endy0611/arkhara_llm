import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export async function buildScene() {
  mkdirSync(resolve(root, 'dist'), { recursive: true });
  await build({
    entryPoints: [resolve(root, 'src/scene.ts')],
    outfile: resolve(root, 'dist/scene.js'),
    bundle: true,
    format: 'iife',
    target: 'es2022',
    minify: false,
    logLevel: 'warning',
  });
  writeFileSync(
    resolve(root, 'dist/index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>hero-frames</title>
<style>html,body{margin:0;background:#0f1318}canvas{display:block}</style></head>
<body><canvas id="c"></canvas><script src="scene.js"></script></body></html>`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildScene();
  console.log('scene built -> dist/scene.js, dist/index.html');
}