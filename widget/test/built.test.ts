import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { JSDOM } from "jsdom";

const BUILT = join(__dirname, "..", "..", "backend", "app", "static", "widget.js");

describe.runIf(existsSync(BUILT))("built widget.js", () => {
  const code = readFileSync(BUILT, "utf8");

  it("is a single file under 40 KB gzip", () => {
    expect(gzipSync(code, { level: 9 }).length).toBeLessThan(40 * 1024);
  });

  it("loads in a fresh page without throwing and exposes window.AkkharaChat", async () => {
    const dom = new JSDOM("<!doctype html><html lang=\"en\"><body></body></html>", { url: "https://customer.test/", runScripts: "outside-only", pretendToBeVisual: true });
    const win = dom.window as unknown as Window & typeof globalThis & { AkkharaChat?: { open(): void; close(): void; destroy(): void } };
    const fetchMock = vi.fn(() => Promise.reject(new TypeError("offline")));
    (win as unknown as { fetch: unknown }).fetch = fetchMock;
    const tag = win.document.createElement("script");
    tag.setAttribute("src", "https://bots.example.com/public/v1/widget.js");
    tag.setAttribute("data-bot", "bot1");
    tag.setAttribute("data-key", "pk_live_abc");
    win.document.body.appendChild(tag);

    expect(() => win.eval(code)).not.toThrow();
    expect(typeof win.AkkharaChat?.open).toBe("function");
    expect(typeof win.AkkharaChat?.close).toBe("function");
    expect(typeof win.AkkharaChat?.destroy).toBe("function");

    await vi.waitFor(() => expect(win.document.querySelector("[data-akkhara]")).not.toBeNull());
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const calls = fetchMock.mock.calls as unknown as [string][];
    expect(calls[0]![0]).toBe("https://bots.example.com/public/v1/bots/bot1/config");
    const root = (win.document.querySelector("[data-akkhara]") as HTMLElement).shadowRoot!;
    await vi.waitFor(() => expect((root.querySelector(".launcher") as HTMLElement).hidden).toBe(false));
    win.AkkharaChat!.destroy();
    expect(win.document.querySelector("[data-akkhara]")).toBeNull();
    win.close();
  });
});