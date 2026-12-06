import { afterEach, describe, expect, it, vi } from "vitest";
import { getVisitorId, randomId, storageKey } from "../src/visitor";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("visitor id", () => {
  it("generates url-safe ids of at least 22 characters", () => {
    for (let i = 0; i < 50; i++) expect(randomId()).toMatch(/^[A-Za-z0-9_-]{22,64}$/);
    expect(randomId()).not.toBe(randomId());
  });

  it("persists in localStorage under akkhara:visitor:{bot}", () => {
    const id = getVisitorId("persist-bot");
    expect(id).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    expect(localStorage.getItem("akkhara:visitor:persist-bot")).toBe(id);
    expect(getVisitorId("persist-bot")).toBe(id);
    expect(storageKey("x")).toBe("akkhara:visitor:x");
  });

  it("keeps ids separate per bot and replaces invalid stored values", () => {
    localStorage.setItem("akkhara:visitor:bad-bot", "short");
    const id = getVisitorId("bad-bot");
    expect(id).not.toBe("short");
    expect(id.length).toBeGreaterThanOrEqual(22);
    expect(getVisitorId("other-bot")).not.toBe(id);
  });

  it("falls back to memory when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const a = getVisitorId("memory-bot");
    expect(a).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    expect(getVisitorId("memory-bot")).toBe(a);
  });
});