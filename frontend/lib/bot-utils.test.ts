import { describe, expect, it } from "vitest";

import {
  activeKeys,
  cleanBotForm,
  fillSnippet,
  isBotFormDirty,
  missingFromDetails,
  normalizeOrigin,
  offendingOrigin,
  readableTextColor,
  validateBotForm,
  botToForm,
} from "@/lib/bot-utils";
import { KEY_ID, makeBot } from "@/test/bot";

describe("normalizeOrigin", () => {
  it.each([
    ["https://example.com", "https://example.com"],
    ["  HTTPS://Example.COM/  ", "https://example.com"],
    ["http://localhost:3000", "http://localhost:3000"],
    ["https://shop.example.com:8443", "https://shop.example.com:8443"],
    ["https://example.com:443", "https://example.com"],
  ])("accepts %s as %s", (input, expected) => {
    expect(normalizeOrigin(input)).toEqual({ ok: true, origin: expected });
  });

  it.each([
    ["", "empty"],
    ["example.com", "scheme"],
    ["ftp://example.com", "scheme"],
    ["https://*.example.com", "wildcard"],
    ["https://example.com/app", "path"],
    ["https://example.com?x=1", "path"],
    ["https://example.com/#top", "path"],
    ["https://", "invalid"],
    ["https://user:pw@example.com", "invalid"],
  ])("rejects %j as %s", (input, reason) => {
    expect(normalizeOrigin(input)).toEqual({ ok: false, reason });
  });
});

describe("fillSnippet", () => {
  const template = '<script src="https://bots.example.com/public/v1/widget.js" data-bot="b1" data-key="YOUR_BOT_KEY" async></script>';
  it("swaps in the key", () => {
    expect(fillSnippet(template, "pk_live_abc")).toContain('data-key="pk_live_abc"');
    expect(fillSnippet(template, "pk_live_abc")).not.toContain("YOUR_BOT_KEY");
  });
  it("keeps the placeholder without a key", () => {
    expect(fillSnippet(template, null)).toBe(template);
  });
});

describe("readableTextColor", () => {
  it("picks white on dark and dark on light colours", () => {
    expect(readableTextColor("#2563eb")).toBe("#ffffff");
    expect(readableTextColor("#000000")).toBe("#ffffff");
    expect(readableTextColor("#ffee00")).toBe("#111827");
    expect(readableTextColor("#ffffff")).toBe("#111827");
  });
  it("falls back to white for an invalid colour", () => {
    expect(readableTextColor("blue")).toBe("#ffffff");
  });
});

describe("error details", () => {
  it("reads BOT_NOT_READY missing items and ignores junk", () => {
    expect(missingFromDetails({ missing: ["documents", "keys", "wat"] })).toEqual(["documents", "keys"]);
    expect(missingFromDetails(null)).toEqual([]);
    expect(missingFromDetails({ missing: "keys" })).toEqual([]);
  });
  it("reads the offending origin from the shapes the backend might use", () => {
    expect(offendingOrigin("ftp://x")).toBe("ftp://x");
    expect(offendingOrigin({ origin: "a" })).toBe("a");
    expect(offendingOrigin({ value: "b" })).toBe("b");
    expect(offendingOrigin(null)).toBeNull();
  });
});

describe("form helpers", () => {
  it("cleans text, blank questions and a blank launcher label", () => {
    const form = botToForm(makeBot());
    const cleaned = cleanBotForm({
      ...form,
      name: "  A  ",
      suggested_questions: [" x ", " "],
      theme: { ...form.theme, launcher_label: "   " },
    });
    expect(cleaned.name).toBe("A");
    expect(cleaned.suggested_questions).toEqual(["x"]);
    expect(cleaned.theme.launcher_label).toBeNull();
  });

  it("is dirty only when a cleaned value differs from the saved bot", () => {
    const bot = makeBot();
    const form = botToForm(bot);
    expect(isBotFormDirty(form, bot)).toBe(false);
    expect(isBotFormDirty({ ...form, name: `${form.name}  ` }, bot)).toBe(false);
    expect(isBotFormDirty({ ...form, suggested_questions: [...form.suggested_questions, ""] }, bot)).toBe(false);
    expect(isBotFormDirty({ ...form, temperature: 1 }, bot)).toBe(true);
  });

  it("reports field errors with nested paths", () => {
    const form = botToForm(makeBot());
    const errors = validateBotForm({ ...form, name: "", theme: { ...form.theme, primary_color: "red" } });
    expect(errors.map((e) => e.field).sort()).toEqual(["name", "theme.primary_color"]);
    expect(validateBotForm(form)).toEqual([]);
  });

  it("counts only keys that are not revoked", () => {
    const base = { prefix: "pk_live_abcd", created_at: "", last_used_at: null };
    expect(activeKeys([{ ...base, id: KEY_ID, revoked_at: null }, { ...base, id: "x", revoked_at: "2026-12-01" }])).toHaveLength(1);
  });
});