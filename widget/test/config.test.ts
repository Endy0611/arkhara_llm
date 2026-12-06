import { describe, expect, it } from "vitest";
import { cleanBase, findScript, parseConfig } from "../src/config";

function script(attrs: Record<string, string>): HTMLScriptElement {
  const s = document.createElement("script");
  for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
  return s;
}

describe("parseConfig", () => {
  it("reads bot and key and defaults data-base to the script origin", () => {
    const cfg = parseConfig(script({ src: "https://bots.example.com/public/v1/widget.js", "data-bot": "abc-123", "data-key": "pk_live_x" }), "https://site.test");
    expect(cfg).toEqual({ bot: "abc-123", key: "pk_live_x", base: "https://bots.example.com" });
  });

  it("keeps a non-default port in the derived base", () => {
    const cfg = parseConfig(script({ src: "http://localhost:8000/public/v1/widget.js", "data-bot": "b", "data-key": "k" }), "https://site.test");
    expect(cfg?.base).toBe("http://localhost:8000");
  });

  it("uses the page origin for a relative src", () => {
    const cfg = parseConfig(script({ src: "/public/v1/widget.js", "data-bot": "b", "data-key": "k" }), "https://site.test");
    expect(cfg?.base).toBe("https://site.test");
  });

  it("honours data-base and strips trailing slashes", () => {
    const cfg = parseConfig(script({ src: "https://cdn.test/w.js", "data-bot": "b", "data-key": "k", "data-base": "https://api.test/prefix//" }), "https://site.test");
    expect(cfg?.base).toBe("https://api.test/prefix");
  });

  it("requires data-bot and data-key", () => {
    expect(parseConfig(script({ "data-key": "k" }), "https://s.test")).toBeNull();
    expect(parseConfig(script({ "data-bot": "b" }), "https://s.test")).toBeNull();
    expect(parseConfig(script({ "data-bot": " ", "data-key": "k" }), "https://s.test")).toBeNull();
    expect(parseConfig(null, "https://s.test")).toBeNull();
  });

  it("rejects bot ids with path characters and unsafe data-base values", () => {
    expect(parseConfig(script({ "data-bot": "../x", "data-key": "k" }), "https://s.test")).toBeNull();
    expect(parseConfig(script({ "data-bot": "b", "data-key": "k", "data-base": "javascript:alert(1)" }), "https://s.test")).toBeNull();
    expect(parseConfig(script({ "data-bot": "b", "data-key": "k", "data-base": "https://u:p@evil.test" }), "https://s.test")).toBeNull();
  });
});

describe("cleanBase / findScript", () => {
  it("cleanBase only accepts plain http(s) URLs", () => {
    expect(cleanBase("https://a.test/")).toBe("https://a.test");
    expect(cleanBase("ftp://a.test")).toBeNull();
    expect(cleanBase("not a url")).toBeNull();
    expect(cleanBase("https://a.test/?q=1")).toBeNull();
  });

  it("findScript falls back to the first matching tag", () => {
    const s = script({ "data-bot": "b", "data-key": "k" });
    document.body.appendChild(s);
    expect(findScript(document)).toBe(s);
    s.remove();
  });
});