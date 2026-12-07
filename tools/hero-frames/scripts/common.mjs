import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const outFrames = resolve(root, '../../frontend/public/frames/hero');

export const SETS = {
  desktop: { width: 1920, height: 1080, count: 180, budgetBytes: 9 * 1024 * 1024 },
  mobile: { width: 1080, height: 1920, count: 120, budgetBytes: 4 * 1024 * 1024 },
};

export const CHAPTERS = [
  { id: 'hero', from: 0.0, to: 0.12 },
  { id: 'ingest', from: 0.12, to: 0.32 },
  { id: 'chunk', from: 0.32, to: 0.52 },
  { id: 'retrieve', from: 0.52, to: 0.72 },
  { id: 'answer', from: 0.72, to: 0.88 },
  { id: 'publish', from: 0.88, to: 1.0 },
];

export const frameName = (i) => `frame-${String(i).padStart(4, '0')}.webp`;
export const progressOf = (i, count) => (i - 1) / (count - 1);

export function buildManifest() {
  const set = (k) => ({
    count: SETS[k].count,
    width: SETS[k].width,
    height: SETS[k].height,
    pattern: `/frames/hero/${k}/frame-%04d.webp`,
  });
  return { version: 1, sets: { desktop: set('desktop'), mobile: set('mobile') }, chapters: CHAPTERS };
}