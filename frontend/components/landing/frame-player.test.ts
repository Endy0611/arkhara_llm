import { describe, expect, it } from "vitest";

import manifestJson from "@/public/frames/hero/manifest.json";
import {
  chapterOpacities,
  chooseSet,
  coverFit,
  diffWindow,
  frameIndexForProgress,
  frameUrl,
  nearestAvailable,
  nextToFetch,
  parseManifest,
  scrollProgress,
  shouldScrub,
  smoothDamp,
  tryParseManifest,
  windowIndices,
} from "@/components/landing/frame-player";

const manifest = parseManifest(manifestJson);

describe("manifest", () => {
  it("accepts the generated manifest", () => {
    expect(manifest.sets.desktop.count).toBe(180);
    expect(manifest.chapters.map((c) => c.id)).toEqual(["hero", "ingest", "chunk", "retrieve", "answer", "publish"]);
  });
  it("rejects broken manifests", () => {
    expect(tryParseManifest(null)).toBeNull();
    expect(tryParseManifest({ ...manifestJson, version: 2 })).toBeNull();
    expect(tryParseManifest({ ...manifestJson, chapters: [{ id: "a", from: 0, to: 0.5 }] })).toBeNull();
    const badPattern = { ...manifestJson, sets: { ...manifestJson.sets, mobile: { ...manifestJson.sets.mobile, pattern: "http://x/%04d.webp" } } };
    expect(() => parseManifest(badPattern)).toThrow(/pattern/);
  });
});

describe("frames", () => {
  it("builds 1-based, zero-padded URLs", () => {
    expect(frameUrl(manifest.sets.desktop, 0)).toBe("/frames/hero/desktop/frame-0001.webp");
    expect(frameUrl(manifest.sets.mobile, 119)).toBe("/frames/hero/mobile/frame-0120.webp");
    expect(() => frameUrl(manifest.sets.mobile, 120)).toThrow(RangeError);
    expect(() => frameUrl(manifest.sets.mobile, -1)).toThrow(RangeError);
  });

  it("maps progress to a frame index at the edges and rounds in between", () => {
    expect(frameIndexForProgress(0, 180)).toBe(0);
    expect(frameIndexForProgress(1, 180)).toBe(179);
    expect(frameIndexForProgress(-0.5, 180)).toBe(0);
    expect(frameIndexForProgress(2, 180)).toBe(179);
    expect(frameIndexForProgress(Number.NaN, 180)).toBe(0);
    expect(frameIndexForProgress(0.5, 180)).toBe(90); // 89.5 rounds up
    expect(frameIndexForProgress(0.5 / 179, 180)).toBe(1);
    expect(frameIndexForProgress(0.4 / 179, 180)).toBe(0);
    expect(frameIndexForProgress(0.7, 1)).toBe(0);
  });

  it("computes scroll progress from the track geometry", () => {
    expect(scrollProgress(0, 5000, 1000)).toBe(0);
    expect(scrollProgress(-2000, 5000, 1000)).toBe(0.5);
    expect(scrollProgress(-9000, 5000, 1000)).toBe(1);
    expect(scrollProgress(300, 5000, 1000)).toBe(0);
    expect(scrollProgress(-10, 800, 1000)).toBe(0);
  });
});

describe("chapters", () => {
  const chapters = manifest.chapters;
  it("start with the hero fully visible and end with the last chapter", () => {
    expect(chapterOpacities(chapters, 0)[0]).toBe(1);
    expect(chapterOpacities(chapters, 1).at(-1)).toBe(1);
  });
  it("never show two chapters at once and fade around each boundary", () => {
    for (let i = 0; i <= 1000; i++) {
      const o = chapterOpacities(chapters, i / 1000);
      expect(o.filter((v) => v > 0).length).toBeLessThanOrEqual(1);
      expect(o.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1);
    }
    expect(chapterOpacities(chapters, 0.12)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(chapterOpacities(chapters, 0.22)[1]).toBe(1);
    const fadingIn = chapterOpacities(chapters, 0.33)[2];
    expect(fadingIn).toBeGreaterThan(0);
    expect(fadingIn).toBeLessThan(1);
  });
});

describe("decoded window and loading order", () => {
  it("selects a clamped window around the current frame", () => {
    expect(windowIndices(0, 180, 3)).toEqual([0, 1, 2, 3]);
    expect(windowIndices(179, 180, 2)).toEqual([177, 178, 179]);
    expect(windowIndices(50, 180)).toHaveLength(21);
  });
  it("loads nearest first and drops what left the window", () => {
    expect(diffWindow([0, 1, 2, 9], 5, 180, 2)).toEqual({ load: [5, 4, 6, 3, 7], drop: [0, 1, 2, 9] });
  });
  it("falls back to the nearest decoded frame", () => {
    expect(nearestAvailable(10, new Set([4, 13]), 180)).toBe(13);
    expect(nearestAvailable(10, new Set([8, 12]), 180)).toBe(8);
    expect(nearestAvailable(10, new Set<number>(), 180)).toBe(-1);
  });
  it("fetches the closest missing frame, forward first", () => {
    expect(nextToFetch(new Set([5]), 5, 10)).toBe(6);
    expect(nextToFetch(new Set([0, 1, 2]), 0, 10)).toBe(3);
    expect(nextToFetch(new Set([0, 1, 2]), 2, 3)).toBe(-1);
  });
});

describe("layout and preferences", () => {
  it("covers the viewport, keeping the right side on desktop", () => {
    const r = coverFit(1600, 900, 1000, 800, 1, 0.5);
    expect(r.sh).toBeCloseTo(900);
    expect(r.sw).toBeCloseTo(1125);
    expect(r.sx).toBeCloseTo(475);
    const wide = coverFit(1600, 900, 2560, 1080, 0.8, 0.5);
    expect(wide.sx).toBe(0);
    expect(wide.sy).toBeCloseTo((900 - 675) / 2);
  });
  it("picks the mobile set on narrow or portrait screens", () => {
    expect(chooseSet(390, 844)).toBe("mobile");
    expect(chooseSet(767, 500)).toBe("mobile");
    expect(chooseSet(900, 1200)).toBe("mobile");
    expect(chooseSet(1440, 900)).toBe("desktop");
  });
  it("does not scrub for reduced motion or save-data", () => {
    expect(shouldScrub({ reducedMotion: false, saveData: false })).toBe(true);
    expect(shouldScrub({ reducedMotion: true, saveData: false })).toBe(false);
    expect(shouldScrub({ reducedMotion: false, saveData: true })).toBe(false);
  });
  it("smooths toward the target without overshoot", () => {
    let s = { value: 0, velocity: 0 };
    for (let i = 0; i < 120; i++) {
      s = smoothDamp(s.value, 100, s.velocity, 0.09, 1 / 60);
      expect(s.value).toBeLessThanOrEqual(100);
    }
    expect(s.value).toBeCloseTo(100, 1);
  });
});