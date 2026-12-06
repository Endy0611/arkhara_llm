/**
 * Pure logic of the scroll-scrubbed hero animation (docs/production.md section 2).
 * No DOM, no timers: everything here is a function of its arguments so it can be unit-tested.
 * The browser runtime lives in `frame-runtime.ts`.
 */

export type FrameSetName = "desktop" | "mobile";

export interface FrameSet {
  count: number;
  width: number;
  height: number;
  /** URL pattern with a 1-based, zero-padded frame number, for example `/frames/hero/desktop/frame-%04d.webp`. */
  pattern: string;
}

export interface Chapter {
  id: string;
  from: number;
  to: number;
}

export interface FrameManifest {
  version: number;
  sets: Record<FrameSetName, FrameSet>;
  chapters: Chapter[];
}

export const POSTERS: Record<FrameSetName, string> = {
  desktop: "/frames/hero/poster.webp",
  mobile: "/frames/hero/poster-mobile.webp",
};

/** Narrow or portrait screens get the portrait frame set. Mirrors the CSS `(min-width: 768px) and (orientation: landscape)`. */
export const DESKTOP_MIN_WIDTH = 768;
/** Frames decoded at once, on each side of the current frame. */
export const WINDOW_RADIUS = 10;
/** Frames fetched before anything else. */
export const EAGER_FRAMES = 12;
/** Fraction of the scroll range used to fade a chapter in and out. */
export const CHAPTER_RAMP = 0.025;

const PATTERN = /%0(\d)d/;

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function parseSet(name: string, input: unknown): FrameSet {
  if (typeof input !== "object" || input === null) throw new Error(`manifest: set "${name}" is missing`);
  const { count, width, height, pattern } = input as Record<string, unknown>;
  if (!isPositiveInt(count) || count < 2) throw new Error(`manifest: set "${name}" needs a count of at least 2`);
  if (!isPositiveInt(width) || !isPositiveInt(height)) throw new Error(`manifest: set "${name}" needs a width and a height`);
  if (typeof pattern !== "string" || !PATTERN.test(pattern) || !pattern.startsWith("/frames/")) {
    throw new Error(`manifest: set "${name}" needs a /frames/ pattern with %04d`);
  }
  return { count, width, height, pattern };
}

/** Validates the manifest written by tools/hero-frames. Throws an Error that says what is wrong. */
export function parseManifest(input: unknown): FrameManifest {
  if (typeof input !== "object" || input === null) throw new Error("manifest: not an object");
  const raw = input as Record<string, unknown>;
  if (raw.version !== 1) throw new Error("manifest: unsupported version");
  const sets = raw.sets as Record<string, unknown> | undefined;
  if (typeof sets !== "object" || sets === null) throw new Error("manifest: sets are missing");
  const chapters = raw.chapters;
  if (!Array.isArray(chapters) || chapters.length === 0) throw new Error("manifest: chapters are missing");
  const parsed: Chapter[] = chapters.map((c, i) => {
    const { id, from, to } = (c ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || id === "") throw new Error(`manifest: chapter ${i} has no id`);
    if (typeof from !== "number" || typeof to !== "number" || !(from >= 0) || !(to <= 1) || !(from < to)) {
      throw new Error(`manifest: chapter "${id}" has a bad range`);
    }
    return { id, from, to };
  });
  if (Math.abs(parsed[0].from) > 1e-6 || Math.abs(parsed[parsed.length - 1].to - 1) > 1e-6) {
    throw new Error("manifest: chapters must cover 0 to 1");
  }
  for (let i = 1; i < parsed.length; i++) {
    if (Math.abs(parsed[i].from - parsed[i - 1].to) > 1e-6) throw new Error("manifest: chapters must be contiguous");
  }
  return { version: 1, sets: { desktop: parseSet("desktop", sets.desktop), mobile: parseSet("mobile", sets.mobile) }, chapters: parsed };
}

/** `parseManifest` that returns null instead of throwing. */
export function tryParseManifest(input: unknown): FrameManifest | null {
  try {
    return parseManifest(input);
  } catch {
    return null;
  }
}

/** URL of the frame at a 0-based index. */
export function frameUrl(set: FrameSet, index: number): string {
  if (!Number.isInteger(index) || index < 0 || index >= set.count) {
    throw new RangeError(`frame index ${index} is outside 0..${set.count - 1}`);
  }
  return set.pattern.replace(PATTERN, (_, digits: string) => String(index + 1).padStart(Number(digits), "0"));
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value <= 0 ? 0 : value > 1 ? 1 : value;
}

/**
 * Scroll progress through a tall track that holds a sticky, viewport-high stage.
 * `trackTop` is the track's `getBoundingClientRect().top`; it scrolls for `trackHeight - viewportHeight`.
 */
export function scrollProgress(trackTop: number, trackHeight: number, viewportHeight: number): number {
  const range = trackHeight - viewportHeight;
  if (!(range > 0)) return 0;
  return clamp01(-trackTop / range);
}

/** Progress 0..1 to a 0-based frame index. */
export function frameIndexForProgress(progress: number, count: number): number {
  if (count <= 1) return 0;
  return Math.round(clamp01(progress) * (count - 1));
}

/**
 * Opacity of every chapter at `progress`. A chapter fades in over the start of its range and out over the end,
 * so around a boundary the outgoing text is gone before the incoming text arrives: two chapters are never visible
 * together. The first chapter starts fully visible and the last one stays visible to the end.
 */
export function chapterOpacities(chapters: readonly Chapter[], progress: number, ramp: number = CHAPTER_RAMP): number[] {
  const p = clamp01(progress);
  const last = chapters.length - 1;
  return chapters.map((chapter, i) => {
    const length = chapter.to - chapter.from;
    const r = Math.min(ramp, length / 3);
    const fadeIn = i === 0 ? 1 : clamp01((p - chapter.from) / r);
    const fadeOut = i === last ? 1 : clamp01((chapter.to - p) / r);
    if (p < chapter.from || p > chapter.to) return 0;
    return Math.min(fadeIn, fadeOut);
  });
}

/** Index of the chapter that owns `progress` (the last one at exactly 1). */
export function activeChapter(chapters: readonly Chapter[], progress: number): number {
  const p = clamp01(progress);
  const i = chapters.findIndex((c) => p >= c.from && p < c.to);
  return i === -1 ? chapters.length - 1 : i;
}

/** Frame indices that should be decoded around `center`, ascending. */
export function windowIndices(center: number, count: number, radius: number = WINDOW_RADIUS): number[] {
  const from = Math.max(0, center - radius);
  const to = Math.min(count - 1, center + radius);
  const out: number[] = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}

/**
 * What to decode and what to release when the window moves to `center`.
 * `load` is ordered nearest first so the frame on screen arrives before its neighbours.
 */
export function diffWindow(
  held: Iterable<number>,
  center: number,
  count: number,
  radius: number = WINDOW_RADIUS,
): { load: number[]; drop: number[] } {
  const wanted = new Set(windowIndices(center, count, radius));
  const have = new Set(held);
  const load = [...wanted].filter((i) => !have.has(i)).sort((a, b) => Math.abs(a - center) - Math.abs(b - center) || a - b);
  const drop = [...have].filter((i) => !wanted.has(i));
  return { load, drop };
}

/** Closest index to `index` that is in `available` (ties go to the earlier frame), or -1. */
export function nearestAvailable(index: number, available: { has(i: number): boolean }, count: number): number {
  for (let d = 0; d < count; d++) {
    if (index - d >= 0 && available.has(index - d)) return index - d;
    if (index + d < count && available.has(index + d)) return index + d;
  }
  return -1;
}

/** Next frame to fetch: the unfetched one closest to `center` (ties go forward), or -1 when everything is fetched. */
export function nextToFetch(done: { has(i: number): boolean }, center: number, count: number): number {
  for (let d = 0; d < count; d++) {
    if (center + d < count && !done.has(center + d)) return center + d;
    if (center - d >= 0 && !done.has(center - d)) return center - d;
  }
  return -1;
}

export interface CoverRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Source rectangle to draw so the image covers a destination box. `anchorX` / `anchorY` (0..1) pick which part of
 * the image survives when it has to be cropped: 1 keeps the right edge, 0 the left edge.
 */
export function coverFit(srcW: number, srcH: number, dstW: number, dstH: number, anchorX = 0.5, anchorY = 0.5): CoverRect {
  if (!(srcW > 0 && srcH > 0 && dstW > 0 && dstH > 0)) return { sx: 0, sy: 0, sw: Math.max(srcW, 0), sh: Math.max(srcH, 0) };
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const sw = dstW / scale;
  const sh = dstH / scale;
  return { sx: (srcW - sw) * clamp01(anchorX), sy: (srcH - sh) * clamp01(anchorY), sw, sh };
}

/**
 * Where the subject sits in each set. Desktop frames keep the subject on the right and the left ~40 % calm for text,
 * so a crop removes mostly empty left side. Mobile frames keep it in the middle band.
 */
export const ANCHORS: Record<FrameSetName, { x: number; y: number }> = {
  desktop: { x: 0.8, y: 0.5 },
  mobile: { x: 0.5, y: 0.5 },
};

export function chooseSet(viewportWidth: number, viewportHeight: number): FrameSetName {
  return viewportWidth < DESKTOP_MIN_WIDTH || viewportHeight >= viewportWidth ? "mobile" : "desktop";
}

/** No scrubbing and no frame loading for people who asked for less motion or less data. */
export function shouldScrub(prefs: { reducedMotion: boolean; saveData: boolean }): boolean {
  return !prefs.reducedMotion && !prefs.saveData;
}

/** Backing-store scale for the canvas: device pixel ratio, capped, and never finer than the source pixels shown. */
export function canvasScale(devicePixelRatio: number, sourcePixelsPerCssPixel: number, maxScale = 2): number {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.max(0.5, Math.min(dpr, maxScale, sourcePixelsPerCssPixel));
}

/** Critically damped smoothing (the SmoothDamp spring): reaches `target` without overshoot. `dt` in seconds. */
export function smoothDamp(
  current: number,
  target: number,
  velocity: number,
  smoothTime: number,
  dt: number,
): { value: number; velocity: number } {
  if (!(dt > 0)) return { value: current, velocity };
  const time = Math.max(0.0001, smoothTime);
  const omega = 2 / time;
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity + omega * change) * dt;
  let nextVelocity = (velocity - omega * temp) * decay;
  let value = target + (change + temp) * decay;
  // Never run past the target.
  if (target - current > 0 === value > target) {
    value = target;
    nextVelocity = 0;
  }
  return { value, velocity: nextVelocity };
}