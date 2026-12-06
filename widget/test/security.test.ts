import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "..", "src");
const BUILT = join(__dirname, "..", "..", "backend", "app", "static", "widget.js");

const FORBIDDEN: [string, RegExp][] = [
  ["innerHTML", /innerHTML/i],
  ["outerHTML", /outerHTML/i],
  ["insertAdjacentHTML", /insertAdjacent(HTML|Element)/i],
  ["document.write", /document\s*\.\s*write/],
  ["eval", /\beval\s*\(/],
  ["new Function", /new\s+Function\b/],
  ["postMessage", /postMessage/],
  ["DOMParser", /DOMParser/],
  ["createContextualFragment", /createContextualFragment/],
  ["srcdoc", /srcdoc/],
  ["XMLHttpRequest", /XMLHttpRequest/],
  ["sendBeacon", /sendBeacon/],
  ["cookie access", /document\s*\.\s*cookie/],
  ["console.log/debug/info/error", /console\s*\.\s*(log|debug|info|error|trace)\b/],
  ["inline event attribute", /setAttribute\(\s*["']on/i],
  ["window listeners", /\b(window|win|document\.defaultView)\s*\.\s*addEventListener/],
];

const sources = readdirSync(SRC).filter((f) => f.endsWith(".ts")).map((f) => [f, readFileSync(join(SRC, f), "utf8")] as const);

describe("forbidden APIs", () => {
  it("finds the source files", () => {
    expect(sources.length).toBeGreaterThanOrEqual(10);
  });

  for (const [name, re] of FORBIDDEN) {
    it(`src/ does not use ${name}`, () => {
      for (const [file, code] of sources) expect(code, `${file} matches ${name}`).not.toMatch(re);
    });
  }

  it.runIf(existsSync(BUILT))("the built bundle does not use any of them", () => {
    const code = readFileSync(BUILT, "utf8");
    for (const [name, re] of FORBIDDEN) expect(code, `widget.js matches ${name}`).not.toMatch(re);
  });

  it("only boot.ts logs, and only a static warning", () => {
    const logging = sources.filter(([, code]) => /console\s*\./.test(code)).map(([f]) => f);
    expect(logging).toEqual(["boot.ts"]);
  });

  it("does not use external resources or web fonts", () => {
    for (const [file, code] of sources) {
      expect(code, file).not.toMatch(/@import|@font-face|url\(\s*["']?https?:/i);
      expect(code, file).not.toMatch(/fonts\.googleapis|cdn\./i);
    }
  });
});