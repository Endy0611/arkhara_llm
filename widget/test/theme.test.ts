import { describe, expect, it } from "vitest";
import { DEFAULT_PRIMARY, accentOn, contrastRatio, contrastText, normalizeTheme, validColor } from "../src/theme";

describe("validColor", () => {
  it("accepts #rrggbb and lower-cases it", () => {
    expect(validColor("#ABCDEF")).toBe("#abcdef");
    expect(validColor(" #12ab34 ")).toBe("#12ab34");
  });

  it("falls back for anything else", () => {
    for (const bad of ["red", "#fff", "#12345g", "#1234567", "url(javascript:x)", "#fff;background:url(x)", "", null, undefined, 42, {}]) {
      expect(validColor(bad)).toBe(DEFAULT_PRIMARY);
    }
  });
});

describe("contrast", () => {
  it("picks white on dark and dark on light", () => {
    expect(contrastText("#000000")).toBe("#ffffff");
    expect(contrastText("#ffffff")).toBe("#111827");
    expect(contrastText("#3b9ad9")).toBe("#111827");
    expect(contrastText("#1e3a8a")).toBe("#ffffff");
  });

  it("is always at least 4.5:1 across the colour cube", () => {
    const steps = [0, 51, 102, 128, 153, 204, 255];
    const hex = (n: number) => n.toString(16).padStart(2, "0");
    for (const r of steps) for (const g of steps) for (const b of steps) {
      const bg = "#" + hex(r) + hex(g) + hex(b);
      expect(contrastRatio(bg, contrastText(bg))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("derives link colours that stay readable on light and dark surfaces", () => {
    for (const c of ["#ffff00", "#3b9ad9", "#00ff00", "#222222"]) {
      expect(contrastRatio(accentOn(c, "#ffffff"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(accentOn(c, "#1c2026"), "#1c2026")).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("normalizeTheme", () => {
  it("applies defaults for missing or hostile input", () => {
    const th = normalizeTheme(null, "Assistant");
    expect(th).toMatchObject({ primary: DEFAULT_PRIMARY, position: "bottom-right", title: "Assistant", launcherLabel: null });
    expect(normalizeTheme({ primary_color: "red;x", position: "top-left", title: 5 }, "A")).toMatchObject({ primary: DEFAULT_PRIMARY, position: "bottom-right", title: "A" });
  });

  it("keeps valid values and limits lengths", () => {
    const th = normalizeTheme({ primary_color: "#10B981", position: "bottom-left", title: "x".repeat(80), launcher_label: " Ask us " }, "A");
    expect(th.primary).toBe("#10b981");
    expect(th.position).toBe("bottom-left");
    expect(th.title).toHaveLength(40);
    expect(th.launcherLabel).toBe("Ask us");
  });
});