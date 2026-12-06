import { describe, expect, it } from "vitest";
import { resolveLang, t, type Key } from "../src/i18n";

describe("resolveLang", () => {
  it("forces en or km regardless of the page", () => {
    expect(resolveLang("km", "en-US", "en")).toBe("km");
    expect(resolveLang("en", "km-KH", "km")).toBe("en");
  });

  it("auto prefers the document language", () => {
    expect(resolveLang("auto", "km-KH", "en-US")).toBe("km");
    expect(resolveLang("auto", "KM", "en-US")).toBe("km");
    expect(resolveLang("auto", "en-US", "km")).toBe("en");
  });

  it("auto falls back to the browser language, then English", () => {
    expect(resolveLang("auto", "", "km-KH")).toBe("km");
    expect(resolveLang("auto", undefined, "fr-FR")).toBe("en");
    expect(resolveLang("auto", "", "")).toBe("en");
    expect(resolveLang("weird", "", "km")).toBe("km");
  });
});

describe("t", () => {
  const keys: Key[] = ["assistant", "you", "open", "close", "launcher", "placeholder", "send", "stop", "stopped", "thinking", "tryAsking", "sources", "page", "retry", "tooLong", "errNetwork", "errRate", "errRateShort", "errBusy", "errUnavailable", "errGeneric", "disabledPlaceholder"];

  it("has a real Khmer translation for every key", () => {
    for (const k of keys) {
      expect(t("km", k)).toMatch(/[\u1780-\u17ff]/);
      expect(t("km", k)).not.toBe(t("en", k));
      expect(t("en", k)).not.toMatch(/[\u1780-\u17ff]/);
    }
  });

  it("round-trips known Khmer strings", () => {
    expect(t("km", "send")).toBe("\u1795\u17d2\u1789\u17be");
    expect(t("km", "assistant")).toBe("\u1787\u17c6\u1793\u17bd\u1799\u1780\u17b6\u179a");
  });

  it("substitutes variables", () => {
    expect(t("en", "errRate", { n: 12 })).toContain("12 seconds");
    expect(t("km", "errRate", { n: 12 })).toContain("12");
    expect(t("en", "tooLong", { n: 1000 })).toContain("1000");
  });
});