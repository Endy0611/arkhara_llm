import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { translate, type MessageKey } from "@/lib/i18n";

const source = readFileSync(path.resolve(import.meta.dirname, "i18n.tsx"), "utf8");
const keys = [...source.matchAll(/^\s+"((?:studio\.|nav\.(?:studio|bot))[\w.]*)":/gm)].map((m) => m[1] as MessageKey);

describe("Studio strings", () => {
  it("finds the Studio keys", () => {
    expect(keys.length).toBeGreaterThan(100);
  });

  it("has a Khmer translation for every English Studio string", () => {
    const missing = [...new Set(keys)].filter((key) => translate("km", key) === translate("en", key));
    expect(missing).toEqual([]);
  });

  it("keeps the same {placeholders} in both languages", () => {
    const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of new Set(keys)) {
      expect(names(translate("km", key)), key).toEqual(names(translate("en", key)));
    }
  });
});