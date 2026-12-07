/**
 * Browser runtime of the scroll-scrubbed hero: loads the frame sequence, keeps a small window of decoded frames
 * and draws the current one on a canvas. All decisions (indices, fades, crops) come from `frame-player.ts`.
 *
 * Memory: compressed frames (WebP blobs, a few MB in total) are kept, but only `WINDOW_RADIUS` frames on each side of
 * the current one are decoded. Nothing here blocks the page: frames load after `load`, four at a time, in idle time.
 */
import {
  ANCHORS,
  EAGER_FRAMES,
  WINDOW_RADIUS,
  canvasScale,
  chapterOpacities,
  chooseSet,
  coverFit,
  diffWindow,
  frameIndexForProgress,
  frameUrl,
  nearestAvailable,
  nextToFetch,
  scrollProgress,
  smoothDamp,
  type FrameManifest,
  type FrameSet,
} from "./frame-player";

type Drawable = ImageBitmap | HTMLImageElement;

export interface ScrubberOptions {
  manifest: FrameManifest;
  /** The story section: receives `data-progress`, `data-frame-index`, `data-set`, `data-loaded`. */
  root: HTMLElement;
  /** The tall element that scrolls; the stage inside it is sticky. */
  track: HTMLElement;
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  /** One element per manifest chapter, in the same order. */
  chapters: HTMLElement[];
  /** Buttons inside the first chapter; made inert once that chapter has faded out. */
  actions?: HTMLElement | null;
}

const CONCURRENCY = 4;
const SMOOTH_TIME = 0.09;
const MAX_RETRIES = 2;

function whenIdle(fn: () => void) {
  if (typeof requestIdleCallback === "function") requestIdleCallback(fn, { timeout: 1200 });
  else setTimeout(fn, 60);
}

/** Starts scrubbing. Returns a cleanup function, or null when the canvas cannot be used (the caller shows the static story). */
export function startScrubber(opts: ScrubberOptions): (() => void) | null {
  const { manifest, root, track, stage, canvas, chapters, actions } = opts;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  let setName = chooseSet(window.innerWidth, window.innerHeight);
  let set: FrameSet = manifest.sets[setName];
  let gen = 0;
  let abort = new AbortController();

  const blobs = new Map<number, Blob>();
  const bitmaps = new Map<number, Drawable>();
  const objectUrls = new Map<number, string>();
  const decoding = new Set<number>();
  const inflight = new Set<number>();
  const cooling = new Set<number>();
  const attempts = new Map<number, number>();
  const gaveUp = new Set<number>();
  let active = 0;

  let cssW = 1;
  let cssH = 1;
  let progress = 0;
  let target = 0;
  let current = 0;
  let velocity = 0;
  let lastTime = 0;
  let raf = 0;
  let layoutRaf = 0;
  let drawn = -1;
  let windowCenter = -1;
  let started = false;
  let positioned = false;
  let disposed = false;
  const lastOpacity = chapters.map(() => -1);

  function dispose(drawable: Drawable, index: number) {
    if ("close" in drawable) drawable.close();
    const url = objectUrls.get(index);
    if (url) {
      URL.revokeObjectURL(url);
      objectUrls.delete(index);
    }
  }

  function resetFrames() {
    gen++;
    abort.abort();
    abort = new AbortController();
    for (const [i, d] of bitmaps) dispose(d, i);
    bitmaps.clear();
    for (const url of objectUrls.values()) URL.revokeObjectURL(url);
    objectUrls.clear();
    blobs.clear();
    decoding.clear();
    inflight.clear();
    cooling.clear();
    attempts.clear();
    gaveUp.clear();
    active = 0;
    drawn = -1;
    windowCenter = -1;
    root.dataset.loaded = "0";
  }

  async function decode(index: number) {
    const g = gen;
    const blob = blobs.get(index);
    if (!blob || decoding.has(index) || bitmaps.has(index)) return;
    decoding.add(index);
    try {
      let drawable: Drawable;
      if (typeof createImageBitmap === "function") {
        drawable = await createImageBitmap(blob);
      } else {
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.src = url;
        try {
          await img.decode();
        } catch (error) {
          URL.revokeObjectURL(url);
          throw error;
        }
        objectUrls.set(index, url);
        drawable = img;
      }
      if (g !== gen) return dispose(drawable, index);
      decoding.delete(index);
      if (Math.abs(index - target) > WINDOW_RADIUS) return dispose(drawable, index);
      bitmaps.set(index, drawable);
      requestTick();
    } catch {
      if (g === gen) decoding.delete(index);
    }
  }

  function syncWindow() {
    if (windowCenter === target) return;
    windowCenter = target;
    const { load, drop } = diffWindow([...bitmaps.keys(), ...decoding], target, set.count);
    for (const i of drop) {
      const d = bitmaps.get(i);
      if (d) {
        dispose(d, i);
        bitmaps.delete(i);
      }
    }
    for (const i of load) if (blobs.has(i)) void decode(i);
  }

  async function fetchFrame(index: number) {
    const g = gen;
    const signal = abort.signal;
    try {
      const response = await fetch(frameUrl(set, index), { signal });
      if (!response.ok) throw new Error(`frame ${index}: ${response.status}`);
      const blob = await response.blob();
      if (g !== gen) return;
      blobs.set(index, blob);
      root.dataset.loaded = String(blobs.size);
      if (Math.abs(index - target) <= WINDOW_RADIUS) void decode(index);
    } catch {
      if (g !== gen || signal.aborted) return;
      const n = (attempts.get(index) ?? 0) + 1;
      attempts.set(index, n);
      if (n > MAX_RETRIES) {
        gaveUp.add(index);
      } else {
        cooling.add(index);
        setTimeout(() => {
          if (g !== gen) return;
          cooling.delete(index);
          pump();
        }, 800 * n);
      }
    }
  }

  const fetched = { has: (i: number) => blobs.has(i) || inflight.has(i) || cooling.has(i) || gaveUp.has(i) };

  /** Keeps up to CONCURRENCY frame requests running. The first frames go out at once, the rest in idle time. */
  function pump() {
    if (!started || disposed) return;
    const g = gen;
    while (active < CONCURRENCY) {
      const index = nextToFetch(fetched, target, set.count);
      if (index < 0) return;
      inflight.add(index);
      active++;
      const run = () => {
        if (g !== gen) return;
        void fetchFrame(index).finally(() => {
          if (g !== gen) return;
          inflight.delete(index);
          active--;
          pump();
        });
      };
      if (blobs.size + inflight.size <= EAGER_FRAMES) run();
      else whenIdle(run);
    }
  }

  function draw(index: number) {
    const use = nearestAvailable(index, bitmaps, set.count);
    if (use < 0 || use === drawn) return;
    const drawable = bitmaps.get(use)!;
    const w = "naturalWidth" in drawable ? drawable.naturalWidth : drawable.width;
    const h = "naturalHeight" in drawable ? drawable.naturalHeight : drawable.height;
    const anchor = ANCHORS[setName];
    const fit = coverFit(w, h, cssW, cssH, anchor.x, anchor.y);
    ctx!.drawImage(drawable, fit.sx, fit.sy, fit.sw, fit.sh, 0, 0, canvas.width, canvas.height);
    drawn = use;
    root.dataset.frameDrawn = String(use);
    canvas.dataset.ready = "true";
  }

  function updateChapters() {
    const opacities = chapterOpacities(manifest.chapters, progress);
    opacities.forEach((o, i) => {
      const el = chapters[i];
      if (!el || Math.abs(o - lastOpacity[i]) < 0.002) return;
      lastOpacity[i] = o;
      const chapter = manifest.chapters[i];
      const direction = progress < (chapter.from + chapter.to) / 2 ? 1 : -1;
      el.style.opacity = o.toFixed(3);
      el.style.transform = `translate3d(0, ${(direction * (1 - o) * 20).toFixed(1)}px, 0)`;
    });
    if (actions) actions.inert = (opacities[0] ?? 0) < 0.5;
  }

  function measure() {
    const rect = track.getBoundingClientRect();
    progress = scrollProgress(rect.top, rect.height, cssH);
    target = frameIndexForProgress(progress, set.count);
    root.dataset.progress = progress.toFixed(3);
    updateChapters();
  }

  function tick(time: number) {
    raf = 0;
    if (disposed || document.hidden) return;
    const dt = lastTime ? Math.min(0.05, (time - lastTime) / 1000) : 1 / 60;
    lastTime = time;
    const next = smoothDamp(current, target, velocity, SMOOTH_TIME, dt);
    current = next.value;
    velocity = next.velocity;
    const settled = Math.abs(current - target) < 0.02 && Math.abs(velocity) < 0.05;
    if (settled) {
      current = target;
      velocity = 0;
    }
    const index = Math.round(current);
    root.dataset.frameIndex = String(index);
    syncWindow();
    draw(index);
    if (settled) lastTime = 0;
    else raf = requestAnimationFrame(tick);
  }

  function requestTick() {
    if (!raf && !disposed && !document.hidden) raf = requestAnimationFrame(tick);
  }

  function layout() {
    layoutRaf = 0;
    if (disposed) return;
    const rect = stage.getBoundingClientRect();
    cssW = Math.max(1, Math.round(rect.width));
    cssH = Math.max(1, Math.round(rect.height));
    const next = chooseSet(window.innerWidth, window.innerHeight);
    if (next !== setName) {
      setName = next;
      set = manifest.sets[next];
      resetFrames();
      positioned = false;
    }
    root.dataset.set = setName;
    const fit = coverFit(set.width, set.height, cssW, cssH);
    const scale = canvasScale(window.devicePixelRatio, fit.sw / cssW);
    canvas.width = Math.round(cssW * scale);
    canvas.height = Math.round(cssH * scale);
    drawn = -1;
    measure();
    if (!positioned) {
      // First layout, or a different frame set: start at the right frame instead of scrubbing there.
      current = target;
      velocity = 0;
      positioned = true;
    }
    syncWindow();
    draw(Math.round(current));
    pump();
    requestTick();
  }

  function requestLayout() {
    if (!layoutRaf && !disposed) layoutRaf = requestAnimationFrame(layout);
  }

  function onScroll() {
    measure();
    requestTick();
  }

  function onVisibility() {
    if (document.hidden) return;
    lastTime = 0;
    measure();
    requestTick();
  }

  function start() {
    if (started || disposed) return;
    started = true;
    pump();
  }

  const resizeObserver = new ResizeObserver(requestLayout);
  resizeObserver.observe(stage);
  window.addEventListener("resize", requestLayout);
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);
  root.dataset.loaded = "0";
  layout();

  // Frames start after the page has finished loading, so they never compete with it.
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });

  return () => {
    disposed = true;
    gen++;
    abort.abort();
    if (raf) cancelAnimationFrame(raf);
    if (layoutRaf) cancelAnimationFrame(layoutRaf);
    resizeObserver.disconnect();
    window.removeEventListener("resize", requestLayout);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("load", start);
    document.removeEventListener("visibilitychange", onVisibility);
    for (const [i, d] of bitmaps) dispose(d, i);
    bitmaps.clear();
    for (const url of objectUrls.values()) URL.revokeObjectURL(url);
    objectUrls.clear();
    blobs.clear();
  };
}