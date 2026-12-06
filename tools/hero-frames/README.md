# hero-frames

Offline renderer for the landing-page hero scroll animation (docs/production.md section 2). A Three.js scene is rendered
frame by frame in headless Chromium (software WebGL, SwiftShader), encoded to WebP and written to
`frontend/public/frames/hero/`. No stock assets, no network, deterministic.

## Re-render

```bash
cd tools/hero-frames
pnpm install                 # Node 22, pnpm; playwright is pinned to 1.56.1 (reuses the installed Chromium 1194)
pnpm exec playwright install chromium   # only if Chromium is missing
pnpm render                  # all frames of both sets, encode, posters, manifest.json  (a few minutes)
pnpm check                   # counts, sizes, manifest, budgets; exits non-zero on failure
```

Other scripts:

| Script | What |
|---|---|
| `pnpm build:scene` | bundles `src/scene.ts` to `dist/scene.js` + `dist/index.html` (also run by `render`) |
| `pnpm render:preview` | 24 frames per set and contact sheets `out/contact-sheet.png` (desktop) and `out/contact-sheet-mobile.png` |
| `pnpm render -- --shots 0.1,0.5 --set desktop` | only those progress values to `out/shots/` (no encoding), for quick iteration |
| `pnpm render -- --set mobile` / `--workers N` | one set only / parallel Chromium instances (default 8) |
| `pnpm render -- --encode-only` | re-encode existing PNGs in `out/png/` (e.g. after changing the budgets) |
| `pnpm typecheck` | `tsc --noEmit` |

## Output (contract)

| Set | Size | Frames | Budget |
|---|---|---|---|
| `desktop/frame-0001.webp` ... | 1600x900 | 180 | 9 MB |
| `mobile/frame-0001.webp` ... | 720x1280 | 120 | 4 MB |
| `poster.webp`, `poster-mobile.webp` | first frame, downscaled | 1 each | tiny |
| `manifest.json` | `{version, sets:{desktop,mobile}, chapters}` | | |

Frame `i` (1-based) is rendered at progress `(i-1)/(count-1)`. `render` picks the highest WebP quality that fits ~94 % of
each budget (binary search on a sample, then verified on the whole set).
Chapters: hero 0-0.12, ingest 0.12-0.32, chunk 0.32-0.52, retrieve 0.52-0.72, answer 0.72-0.88, publish 0.88-1.

## Tweaking the scene

Everything lives in `src/` and is a pure function of `progress` (`window.renderFrame(progress, width, height)`): no clock,
no `Math.random`, only the seeded `mulberry32` in `util.ts`.

- `src/scene.ts`: camera tracks (`camAz`, `camEl`, `camW`, `camH`, `camTx`, `camTy`; the camera distance is fitted so that
  the content width/height `camW/camH` fills `fracW/fracH` of the frame, see `layoutFor`), page poses (`pages` keys),
  chunk timing (`c1` split, `c3` peel, `c2` fly to cloud), point cloud and retrieval (`LIT`, `litAmount`), the chat panel,
  source page, browser mock-up, bubble dock, snippet bar, bloom and the final grain/vignette/calm pass.
- `src/textures.ts`: all canvas textures (page bars, labels, chat panel, browser, bubble, snippet). Only bars, numbers and
  symbols, never words: the HTML overlay supplies the (bilingual) text.
- Composition: desktop shifts the subject to the right (`shiftX`) and darkens the left ~40 % in the final shader (`calm`);
  mobile centres the subject in the middle band and darkens the top and bottom thirds. Mobile is the same scene with a
  portrait camera fit, not a crop.
- Banding: a static (frame-independent) triangular dither of about 1.7/255 is added in the final pass, so WebP does not
  band in the dark gradients and the noise does not flicker while scrubbing.

Generated folders (`node_modules/`, `dist/`, `out/`) are git-ignored.