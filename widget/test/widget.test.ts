import { afterEach, describe, expect, it } from "vitest";
import { BASE, CONFIG, HANG, KEY, ask, errorBody, frame, input, launcher, mount, q, setup, streamResponse } from "./helpers";
import type { Widget } from "../src/ui";

const widgets: Widget[] = [];
function boot(handler: Parameters<typeof setup>[0], config?: Record<string, unknown>) {
  const s = setup(handler, config);
  const m = mount(s.fetchImpl);
  widgets.push(m.widget);
  return { ...s, ...m };
}
const ready = (root: ShadowRoot) => expect.poll(() => launcher(root).hidden).toBe(false);
const text = (root: ParentNode, sel: string) => Array.from(root.querySelectorAll(sel)).map((e) => e.textContent);
const bubbles = (root: ParentNode, role: string) => text(root, `.msg.${role} .bubble`);

afterEach(() => {
  widgets.splice(0).forEach((w) => w.destroy());
  document.body.replaceChildren();
});

describe("lifecycle", () => {
  it("mounts a shadow-DOM host with a closed bubble and no key in the DOM", async () => {
    const { widget, root } = boot(() => streamResponse([]));
    expect(widget.host.isConnected).toBe(true);
    expect(widget.host.shadowRoot).not.toBeNull();
    await ready(root);
    expect(launcher(root).getAttribute("aria-expanded")).toBe("false");
    expect(launcher(root).getAttribute("aria-label")).toBeTruthy();
    expect(q(root, ".root").hasAttribute("data-open")).toBe(false);
    expect(root.innerHTML).not.toContain(KEY);
    expect(document.body.innerHTML).not.toContain(KEY);
  });

  it("exposes a labelled, non-modal dialog and a polite live region", async () => {
    const { root } = boot(() => streamResponse([]));
    await ready(root);
    const panel = q(root, "section");
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("aria-label")).toBe("Docs Bot");
    expect(q(root, "[aria-live]").getAttribute("aria-live")).toBe("polite");
    expect(launcher(root).getAttribute("aria-controls")).toBe(panel.id);
  });

  it("opens with focus in the input, closes with Escape and returns focus to the launcher", async () => {
    const { root } = boot(() => streamResponse([]));
    await ready(root);
    launcher(root).click();
    expect(launcher(root).getAttribute("aria-expanded")).toBe("true");
    expect(q(root, ".root").hasAttribute("data-open")).toBe(true);
    expect(root.activeElement).toBe(input(root));
    input(root).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    expect(launcher(root).getAttribute("aria-expanded")).toBe("false");
    expect(q(root, ".root").hasAttribute("data-open")).toBe(false);
    expect(root.activeElement).toBe(launcher(root));
  });

  it("supports open()/close() from the host page and the close button", async () => {
    const { widget, root } = boot(() => streamResponse([]));
    await ready(root);
    widget.open();
    expect(launcher(root).getAttribute("aria-expanded")).toBe("true");
    q<HTMLButtonElement>(root, "header button").click();
    expect(launcher(root).getAttribute("aria-expanded")).toBe("false");
    expect(root.activeElement).toBe(launcher(root));
    widget.open();
    widget.close();
    expect(q(root, ".root").hasAttribute("data-open")).toBe(false);
  });

  it("queues open() until the config has loaded", async () => {
    const { widget, root } = boot(() => streamResponse([]));
    widget.open();
    await expect.poll(() => launcher(root).getAttribute("aria-expanded")).toBe("true");
  });

  it("destroy removes the host and stops network use", async () => {
    const { widget, calls, root } = boot(() => streamResponse([HANG]));
    await ready(root);
    widget.destroy();
    expect(widget.host.isConnected).toBe(false);
    const n = calls.length;
    widget.open();
    await new Promise((r) => setTimeout(r, 10));
    expect(calls.length).toBe(n);
    widget.destroy();
  });

  it("applies the theme and rejects unsafe colours", async () => {
    const good = boot(() => streamResponse([]), { ...CONFIG, theme: { primary_color: "#10b981", position: "bottom-left", title: "<b>Hi</b>", launcher_label: "Ask us" } });
    await ready(good.root);
    const r = q<HTMLElement>(good.root, ".root");
    expect(r.style.getPropertyValue("--p")).toBe("#10b981");
    expect(r.getAttribute("data-pos")).toBe("bottom-left");
    expect(q(good.root, "h2").textContent).toBe("<b>Hi</b>");
    expect(q(good.root, "b")).toBeNull();
    expect(q(good.root, ".launcher span").textContent).toBe("Ask us");
    expect(launcher(good.root).getAttribute("aria-label")).toContain("Ask us");
    const bad = boot(() => streamResponse([]), { ...CONFIG, theme: { primary_color: "red;background:url(//evil)", position: "top" } });
    await ready(bad.root);
    expect(q<HTMLElement>(bad.root, ".root").style.getPropertyValue("--p")).toBe("#3b9ad9");
  });

  it("uses Khmer strings when the bot language is km", async () => {
    const { root } = boot(() => streamResponse([]), { ...CONFIG, language: "km", theme: { ...CONFIG.theme, title: "" } });
    await ready(root);
    expect(launcher(root).getAttribute("aria-label")).toMatch(/[\u1780-\u17ff]/);
    expect(q(root, "h2").textContent).toMatch(/[\u1780-\u17ff]/);
    expect(input(root).placeholder).toMatch(/[\u1780-\u17ff]/);
  });
});

describe("welcome, suggestions, history", () => {
  it("shows the welcome message as safe markdown and suggestion chips", async () => {
    const { root } = boot(() => streamResponse([]), { ...CONFIG, welcome_message: "Hi **there** <img src=x onerror=alert(1)>" });
    await ready(root);
    expect(q(root, ".msg.assistant .bubble strong").textContent).toBe("there");
    expect(q(root, "img")).toBeNull();
    expect(text(root, ".suggest button")).toEqual(["What is Akkhara?", "How do I upload?"]);
    expect(q<HTMLElement>(root, ".suggest").hidden).toBe(false);
  });

  it("loads and renders history once, on first open", async () => {
    const s = setup(() => streamResponse([]));
    const history = [{ role: "user", content: "old question" }, { role: "assistant", content: "old **answer**" }];
    const fetchImpl = async (url: string, init?: RequestInit) => (url.includes("/history") ? (s.calls.push({ url, init: init ?? {} }), new Response(JSON.stringify({ items: history }), { status: 200 })) : s.fetchImpl(url, init));
    const m = mount(fetchImpl, "h".repeat(22));
    widgets.push(m.widget);
    await ready(m.root);
    expect(s.calls.some((c) => c.url.includes("/history"))).toBe(false);
    launcher(m.root).click();
    await expect.poll(() => bubbles(m.root, "user")).toEqual(["old question"]);
    expect(q(m.root, ".msg.assistant:nth-child(3) strong").textContent).toBe("answer");
    expect(s.calls.filter((c) => c.url.includes("/history"))).toHaveLength(1);
    expect(s.calls.find((c) => c.url.includes("/history"))!.url).toContain("visitor_id=" + "h".repeat(22));
    launcher(m.root).click();
    launcher(m.root).click();
    expect(s.calls.filter((c) => c.url.includes("/history"))).toHaveLength(1);
    expect(q<HTMLElement>(m.root, ".suggest").hidden).toBe(true);
  });
});

describe("streaming chat", () => {
  const answer = [
    frame("metadata", { message_id: "m1" }),
    frame("token", { content: "Hello " }).slice(0, 20),
    frame("token", { content: "Hello " }).slice(20) + frame("token", { content: "**world**" }),
    frame("sources", { items: [{ label: "S1", document_name: "guide.pdf", page_number: 3 }, { label: "S2", document_name: "faq.pdf", page_number: null }] }),
    frame("done", { content: "Hello **world**" }),
  ];

  it("streams tokens into the bubble, shows source chips, then finishes", async () => {
    const { root, calls } = boot((_u, init) => streamResponse(answer, init.signal));
    await ready(root);
    launcher(root).click();
    ask(root, "  What is it?  ");
    await expect.poll(() => bubbles(root, "assistant").at(-1)).toBe("Hello world");
    expect(bubbles(root, "user")).toEqual(["What is it?"]);
    expect(q(root, ".msg.assistant:last-child strong").textContent).toBe("world");
    expect(text(root, ".chip")).toEqual(["S1 \u00b7 guide.pdf \u00b7 p. 3", "S2 \u00b7 faq.pdf"]);
    await expect.poll(() => q<HTMLElement>(root, ".act[type=button]").hidden).toBe(true);
    expect(q(root, "[aria-live]").textContent).toBe("Hello **world**");
    expect(input(root).disabled).toBe(false);
    expect(root.activeElement).toBe(input(root));

    const chat = calls.find((c) => c.url.endsWith("/chat"))!;
    expect(chat.url).toBe(`${BASE}/public/v1/bots/bot1/chat`);
    expect((chat.init.headers as Record<string, string>)["X-Bot-Key"]).toBe(KEY);
    expect(chat.init.credentials).toBe("omit");
    expect(JSON.parse(chat.init.body as string)).toEqual({ question: "What is it?", visitor_id: "v".repeat(22) });
    expect(q<HTMLElement>(root, ".suggest").hidden).toBe(true);
  });

  it("hides source chips when show_sources is off", async () => {
    const { root } = boot(() => streamResponse(answer), { ...CONFIG, show_sources: false });
    await ready(root);
    launcher(root).click();
    ask(root, "q");
    await expect.poll(() => bubbles(root, "assistant").at(-1)).toBe("Hello world");
    expect(root.querySelectorAll(".chip")).toHaveLength(0);
  });

  it("renders model markup as inert text", async () => {
    const evil = "<img src=x onerror=alert(1)> [x](javascript:alert(1)) <script>alert(1)</script>";
    const { root } = boot(() => streamResponse([frame("token", { content: evil }), frame("done", { content: evil })]));
    await ready(root);
    launcher(root).click();
    ask(root, "q");
    await expect.poll(() => bubbles(root, "assistant").at(-1)).toContain("<script>alert(1)</script>");
    expect(root.querySelector("img, script, a")).toBeNull();
  });

  it("clicking a suggestion sends it", async () => {
    const { root, calls } = boot(() => streamResponse(answer));
    await ready(root);
    launcher(root).click();
    q<HTMLButtonElement>(root, ".suggest button").click();
    await expect.poll(() => calls.some((c) => c.url.endsWith("/chat"))).toBe(true);
    expect(bubbles(root, "user")).toEqual(["What is Akkhara?"]);
  });

  it("sends on Enter but not Shift+Enter, and ignores empty input", async () => {
    const { root, calls } = boot(() => streamResponse(answer));
    await ready(root);
    launcher(root).click();
    const el = input(root);
    el.value = "   ";
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    el.value = "line";
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true }));
    expect(calls.some((c) => c.url.endsWith("/chat"))).toBe(false);
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await expect.poll(() => calls.some((c) => c.url.endsWith("/chat"))).toBe(true);
  });

  it("refuses questions over 1000 characters without calling the server", async () => {
    const { root, calls } = boot(() => streamResponse(answer));
    await ready(root);
    launcher(root).click();
    ask(root, "x".repeat(1001));
    expect(calls.some((c) => c.url.endsWith("/chat"))).toBe(false);
    expect(q(root, ".notice").textContent).toContain("1000");
    expect(input(root).maxLength).toBe(1000);
  });

  it("allows one answer at a time", async () => {
    const { root, calls } = boot((_u, init) => streamResponse([frame("token", { content: "a" }), HANG], init.signal));
    await ready(root);
    launcher(root).click();
    ask(root, "first");
    await expect.poll(() => bubbles(root, "assistant").at(-1)).toBe("a");
    ask(root, "second");
    expect(calls.filter((c) => c.url.endsWith("/chat"))).toHaveLength(1);
  });

  it("Stop aborts the request and keeps the partial answer", async () => {
    let signal: AbortSignal | null | undefined;
    const { root } = boot((_u, init) => {
      signal = init.signal;
      return streamResponse([frame("token", { content: "partial" }), HANG], init.signal);
    });
    await ready(root);
    launcher(root).click();
    ask(root, "q");
    await expect.poll(() => bubbles(root, "assistant").at(-1)).toBe("partial");
    const stop = q<HTMLButtonElement>(root, ".act[type=button]");
    expect(stop.hidden).toBe(false);
    expect(stop.getAttribute("aria-label")).toBe("Stop");
    stop.click();
    expect(signal!.aborted).toBe(true);
    await expect.poll(() => stop.hidden).toBe(true);
    expect(bubbles(root, "assistant").at(-1)).toBe("partial");
    expect(q(root, ".stopped").textContent).toBe("Stopped");
    expect(q(root, ".error")).toBeNull();
    expect(input(root).disabled).toBe(false);
  });

  it("Stop before any token removes the empty answer bubble", async () => {
    const { root } = boot((_u, init) => streamResponse([HANG], init.signal));
    await ready(root);
    launcher(root).click();
    ask(root, "q");
    await expect.poll(() => q(root, ".dots")).not.toBeNull();
    q<HTMLButtonElement>(root, ".act[type=button]").click();
    await expect.poll(() => q<HTMLElement>(root, ".act[type=button]").hidden).toBe(true);
    expect(root.querySelectorAll(".msg.assistant")).toHaveLength(1);
  });

  it("destroy during a stream aborts it", async () => {
    let signal: AbortSignal | null | undefined;
    const { root, widget } = boot((_u, init) => {
      signal = init.signal;
      return streamResponse([HANG], init.signal);
    });
    await ready(root);
    launcher(root).click();
    ask(root, "q");
    await expect.poll(() => signal).toBeDefined();
    widget.destroy();
    expect(signal!.aborted).toBe(true);
  });
});

describe("error handling", () => {
  async function sendWith(handler: Parameters<typeof setup>[0], config?: Record<string, unknown>) {
    const b = boot(handler, config);
    await ready(b.root);
    launcher(b.root).click();
    ask(b.root, "hello");
    return b;
  }

  it("429 shows the Retry-After wait", async () => {
    const { root } = await sendWith(() => errorBody("RATE_LIMITED", 429, { "Retry-After": "23" }));
    await expect.poll(() => text(root, ".error")[0]).toContain("23 seconds");
    expect(input(root).disabled).toBe(false);
  });

  it("BOT_BUSY asks to try again", async () => {
    const { root } = await sendWith(() => errorBody("BOT_BUSY", 503, { "Retry-After": "3" }));
    await expect.poll(() => text(root, ".error")[0]).toContain("busy");
    expect(input(root).disabled).toBe(false);
  });

  it.each(["INVALID_BOT_KEY", "FORBIDDEN_ORIGIN", "BOT_UNAVAILABLE"])("%s shows a neutral message and disables chat but keeps the bubble", async (code) => {
    const { root } = await sendWith(() => errorBody(code, code === "INVALID_BOT_KEY" ? 401 : 403));
    await expect.poll(() => input(root).disabled).toBe(true);
    expect(q(root, ".notice").textContent).toBe("This assistant is not available right now.");
    expect(root.innerHTML).not.toMatch(/internal detail|secret\.py|FORBIDDEN|INVALID_BOT_KEY|BOT_UNAVAILABLE/);
    expect(launcher(root)).not.toBeNull();
    expect(launcher(root).hidden).toBe(false);
    expect(q<HTMLButtonElement>(root, ".act").disabled).toBe(true);
    ask(root, "again");
    expect(root.querySelectorAll(".msg.user")).toHaveLength(1);
  });

  it("network failure shows a retry hint and Retry resends the question", async () => {
    let attempt = 0;
    const { root, calls } = await sendWith(() => {
      attempt++;
      if (attempt === 1) return Promise.reject(new TypeError("Failed to fetch")) as unknown as Response;
      return streamResponse([frame("token", { content: "back" }), frame("done", { content: "back" })]);
    });
    await expect.poll(() => text(root, ".error")[0]).toContain("Check your connection");
    expect(root.innerHTML).not.toContain("Failed to fetch");
    q<HTMLButtonElement>(root, ".error button").click();
    await expect.poll(() => bubbles(root, "assistant").at(-1)).toBe("back");
    expect(bubbles(root, "user")).toEqual(["hello"]);
    expect(calls.filter((c) => c.url.endsWith("/chat"))).toHaveLength(2);
    expect(q(root, ".error")).toBeNull();
  });

  it("an error event mid-stream keeps the partial text and shows a generic message", async () => {
    const { root } = await sendWith(() => streamResponse([frame("token", { content: "half" }), frame("error", { code: "GENERATION_FAILED", message: "Traceback /srv/app" })]));
    await expect.poll(() => text(root, ".error")[0]).toBe("Something went wrong. Please try again.");
    expect(bubbles(root, "assistant").at(-1)).toBe("half");
    expect(root.innerHTML).not.toContain("Traceback");
  });

  it("a rejected config keeps the bubble, disables chat and explains on open", async () => {
    const calls: string[] = [];
    const fetchImpl = async (url: string) => {
      calls.push(url);
      return errorBody("FORBIDDEN_ORIGIN", 403);
    };
    const m = mount(fetchImpl);
    widgets.push(m.widget);
    await ready(m.root);
    launcher(m.root).click();
    expect(input(m.root).disabled).toBe(true);
    expect(q(m.root, ".notice").textContent).toBe("This assistant is not available right now.");
    expect(q(m.root, ".notice button")).toBeNull();
    expect(m.root.activeElement).toBe(q(m.root, "header button"));
  });

  it("a network error on config offers Retry, which recovers", async () => {
    let n = 0;
    const s = setup(() => streamResponse([]));
    const fetchImpl = async (url: string, init?: RequestInit) => {
      if (url.includes("/config") && n++ === 0) throw new TypeError("Failed to fetch");
      return s.fetchImpl(url, init);
    };
    const m = mount(fetchImpl);
    widgets.push(m.widget);
    await ready(m.root);
    expect(q(m.root, ".notice button")).not.toBeNull();
    q<HTMLButtonElement>(m.root, ".notice button").click();
    await expect.poll(() => input(m.root).disabled).toBe(false);
    expect(q<HTMLElement>(m.root, ".notice").hidden).toBe(true);
  });
});