import { afterEach, describe, expect, it, vi } from "vitest";
import { boot } from "../src/boot";
import { CONFIG, json } from "./helpers";

type W = Window & typeof globalThis & { AkkharaChat?: { open(): void; close(): void; destroy(): void } };
const w = window as W;

function snippet(): HTMLScriptElement {
  const s = document.createElement("script");
  s.setAttribute("src", "https://bots.example.com/public/v1/widget.js");
  s.setAttribute("data-bot", "bot1");
  s.setAttribute("data-key", "pk_live_abc");
  return s;
}

const hosts = () => document.querySelectorAll("[data-akkhara]");

afterEach(() => {
  w.AkkharaChat?.destroy();
  delete w.AkkharaChat;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("boot", () => {
  it("exposes window.AkkharaChat and mounts exactly once", async () => {
    const fetchMock = vi.fn(async (url: string) => (url.endsWith("/config") ? json(CONFIG) : json({ items: [] })));
    vi.stubGlobal("fetch", fetchMock);
    const a = boot(w, snippet());
    const b = boot(w, snippet());
    expect(a).toBe(b);
    expect(w.AkkharaChat).toBe(a);
    expect(Object.keys(w.AkkharaChat!).sort()).toEqual(["close", "destroy", "open"]);
    expect(hosts()).toHaveLength(1);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0]! as unknown as [string, RequestInit];
    expect(url).toBe("https://bots.example.com/public/v1/bots/bot1/config");
    expect((init.headers as Record<string, string>)["X-Bot-Key"]).toBe("pk_live_abc");
    expect(init.credentials).toBe("omit");
  });

  it("waits for DOMContentLoaded and removes its listener on destroy", () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("offline"))));
    const state = vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const api = boot(w, snippet())!;
    expect(hosts()).toHaveLength(0);
    expect(add).toHaveBeenCalledWith("DOMContentLoaded", expect.any(Function), expect.anything());
    api.destroy();
    expect(remove).toHaveBeenCalledWith("DOMContentLoaded", add.mock.calls[0]![1]);
    document.dispatchEvent(new Event("DOMContentLoaded"));
    expect(hosts()).toHaveLength(0);
    state.mockRestore();
  });

  it("mounts after DOMContentLoaded and honours open() called before that", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.endsWith("/config") ? json(CONFIG) : json({ items: [] }))));
    const state = vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
    const api = boot(w, snippet())!;
    api.open();
    expect(hosts()).toHaveLength(0);
    document.dispatchEvent(new Event("DOMContentLoaded"));
    expect(hosts()).toHaveLength(1);
    const root = (hosts()[0] as HTMLElement).shadowRoot!;
    await vi.waitFor(() => expect(root.querySelector(".launcher")!.getAttribute("aria-expanded")).toBe("true"));
    state.mockRestore();
  });

  it("leaves no global listeners behind after destroy", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.endsWith("/config") ? json(CONFIG) : json({ items: [] }))));
    const winAdd = vi.spyOn(window, "addEventListener");
    const docAdd = vi.spyOn(document, "addEventListener");
    const bodyAdd = vi.spyOn(document.body, "addEventListener");
    const api = boot(w, snippet())!;
    await vi.waitFor(() => expect(hosts()).toHaveLength(1));
    api.open();
    api.destroy();
    expect(winAdd).not.toHaveBeenCalled();
    expect(docAdd).not.toHaveBeenCalled();
    expect(bodyAdd).not.toHaveBeenCalled();
    expect(hosts()).toHaveLength(0);
    api.open();
    expect(hosts()).toHaveLength(0);
  });

  it("does nothing without data-bot or data-key", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const s = snippet();
    s.removeAttribute("data-key");
    expect(boot(w, s)).toBeNull();
    expect(w.AkkharaChat).toBeUndefined();
    expect(hosts()).toHaveLength(0);
    expect(warn.mock.calls.flat().join(" ")).not.toContain("pk_live");
  });
});