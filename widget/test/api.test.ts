import { describe, expect, it, vi } from "vitest";
import { ApiError, createApi, isAbort, isFatal } from "../src/api";
import { BASE, CONFIG, HANG, KEY, errorBody, frame, json, streamResponse } from "./helpers";

const noop = () => undefined;

function api(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const a = createApi({
    base: BASE,
    bot: "bot 1",
    key: KEY,
    fetchImpl: async (url, init = {}) => {
      calls.push({ url, init });
      return handler(url, init);
    },
  });
  return { a, calls };
}

async function failure(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    return e as ApiError;
  }
  throw new Error("expected a rejection");
}

describe("requests", () => {
  it("sends the key header, omits cookies and encodes the bot id", async () => {
    const { a, calls } = api(() => json(CONFIG));
    const cfg = await a.config();
    expect(cfg.welcome_message).toBe(CONFIG.welcome_message);
    expect(calls[0]!.url).toBe(`${BASE}/public/v1/bots/bot%201/config`);
    expect((calls[0]!.init.headers as Record<string, string>)["X-Bot-Key"]).toBe(KEY);
    expect(calls[0]!.init.credentials).toBe("omit");
  });

  it("posts chat as JSON with question and visitor_id", async () => {
    const { a, calls } = api(() => streamResponse([frame("done", { content: "x" })]));
    await a.chat("hi?", "v".repeat(22), { onToken: noop });
    const init = calls[0]!.init;
    expect(calls[0]!.url).toBe(`${BASE}/public/v1/bots/bot%201/chat`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("omit");
    expect(JSON.parse(init.body as string)).toEqual({ question: "hi?", visitor_id: "v".repeat(22) });
  });

  it("sanitises a hostile config body", async () => {
    const { a } = api(() => json({ welcome_message: 5, suggested_questions: ["ok", 3, "", "b", "c", "d", "e"], language: "fr", show_sources: "yes", theme: "x" }));
    const c = await a.config();
    expect(c.welcome_message).toBe("");
    expect(c.suggested_questions).toEqual(["ok", "b", "c", "d"]);
    expect(c.language).toBe("auto");
    expect(c.show_sources).toBe(false);
  });

  it("loads only well-formed history items", async () => {
    const { a, calls } = api(() => json({ items: [{ role: "user", content: "q" }, { role: "system", content: "x" }, { role: "assistant", content: 5 }, { role: "assistant", content: "a" }] }));
    expect(await a.history("abc")).toEqual([{ role: "user", content: "q" }, { role: "assistant", content: "a" }]);
    expect(calls[0]!.url).toContain("/history?visitor_id=abc");
  });

  it("keeps sources whose label is a number, as the backend sends them", async () => {
    const { a } = api(() => new Response(`event: sources\ndata: {"items":[{"label":1,"document_name":"a.pdf","page_number":3},{"label":"2","document_name":"b.pdf","page_number":null},{"label":{},"document_name":"x"}]}\n\nevent: done\ndata: {"content":"ok"}\n\n`, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    let seen: unknown[] = [];
    await a.chat("q", "v".repeat(22), { onToken: () => {}, onSources: (items) => (seen = items) }, new AbortController().signal);
    expect(seen).toEqual([
      { label: "1", document_name: "a.pdf", page_number: 3 },
      { label: "2", document_name: "b.pdf", page_number: null },
    ]);
  });

  it("accepts the uppercase roles the backend really sends", async () => {
    const { a } = api(() => json({ items: [{ role: "USER", content: "q" }, { role: "ASSISTANT", content: "a" }, { role: "SYSTEM", content: "x" }] }));
    expect(await a.history("abc")).toEqual([{ role: "user", content: "q" }, { role: "assistant", content: "a" }]);
  });
});

describe("error mapping", () => {
  it("maps the error envelope code and status", async () => {
    const { a } = api(() => errorBody("FORBIDDEN_ORIGIN", 403));
    const e = await failure(a.config());
    expect(e.code).toBe("FORBIDDEN_ORIGIN");
    expect(e.status).toBe(403);
    expect(isFatal(e)).toBe(true);
  });

  it("reads Retry-After for 429 and clamps it", async () => {
    const { a } = api(() => errorBody("RATE_LIMITED", 429, { "Retry-After": "17" }));
    const e = await failure(a.chat("q", "v".repeat(22), { onToken: noop }));
    expect(e).toMatchObject({ code: "RATE_LIMITED", status: 429, retryAfter: 17 });
    const big = api(() => errorBody("RATE_LIMITED", 429, { "Retry-After": "999999" }));
    expect((await failure(big.a.chat("q", "v".repeat(22), { onToken: noop }))).retryAfter).toBe(3600);
  });

  it("treats BOT_BUSY as retryable, not fatal", async () => {
    const { a } = api(() => errorBody("BOT_BUSY", 503, { "Retry-After": "5" }));
    const e = await failure(a.chat("q", "v".repeat(22), { onToken: noop }));
    expect(e.code).toBe("BOT_BUSY");
    expect(isFatal(e)).toBe(false);
  });

  it("falls back to an HTTP_ code for non-JSON bodies and ignores odd codes", async () => {
    expect((await failure(api(() => new Response("<html>oops</html>", { status: 502 })).a.config())).code).toBe("HTTP_502");
    expect((await failure(api(() => errorBody("lowercase <script>", 400)).a.config())).code).toBe("HTTP_400");
  });

  it("maps fetch rejections to NETWORK and passes aborts through", async () => {
    const e = await failure(api(() => Promise.reject(new TypeError("Failed to fetch"))).a.config());
    expect(e.code).toBe("NETWORK");
    const abort = new DOMException("x", "AbortError");
    await expect(api(() => Promise.reject(abort)).a.config()).rejects.toSatisfy(isAbort);
  });
});

describe("streaming", () => {
  it("delivers metadata, tokens, sources and done across split chunks", async () => {
    const wire =
      frame("metadata", { message_id: "m1" }) + frame("token", { content: "Hel" }) + frame("token", { content: "lo" }) +
      frame("sources", { items: [{ label: "S1", document_name: "a.pdf", page_number: 3 }, { label: 5 }, { label: "S2", document_name: "b.pdf", page_number: null }] }) +
      frame("done", { content: "Hello" });
    const parts: string[] = [];
    for (let i = 0; i < wire.length; i += 7) parts.push(wire.slice(i, i + 7));
    const { a } = api(() => streamResponse(parts));
    const got = { meta: "", tokens: "", sources: [] as unknown[], done: "" };
    await a.chat("q", "v".repeat(22), {
      onMetadata: (m) => (got.meta = m),
      onToken: (c) => (got.tokens += c),
      onSources: (s) => (got.sources = s),
      onDone: (c) => (got.done = c),
    });
    expect(got).toEqual({
      meta: "m1",
      tokens: "Hello",
      sources: [{ label: "S1", document_name: "a.pdf", page_number: 3 }, { label: "S2", document_name: "b.pdf", page_number: null }],
      done: "Hello",
    });
  });

  it("ignores malformed frames and unknown events", async () => {
    const wire = "event: token\ndata: {not json\n\nevent: weird\ndata: {}\n\nevent: token\ndata: {\"content\":5}\n\n" + frame("token", { content: "ok" }) + frame("done", { content: "ok" });
    const { a } = api(() => streamResponse([wire]));
    let text = "";
    await a.chat("q", "v".repeat(22), { onToken: (c) => (text += c) });
    expect(text).toBe("ok");
  });

  it("raises the code of an error event", async () => {
    const { a } = api(() => streamResponse([frame("token", { content: "x" }), frame("error", { code: "GENERATION_FAILED", message: "/srv/x.py line 3" })]));
    const e = await failure(a.chat("q", "v".repeat(22), { onToken: noop }));
    expect(e.code).toBe("GENERATION_FAILED");
  });

  it("flags a stream that ends without done as interrupted", async () => {
    const { a } = api(() => streamResponse([frame("token", { content: "x" })]));
    expect((await failure(a.chat("q", "v".repeat(22), { onToken: noop }))).code).toBe("STREAM_INTERRUPTED");
  });

  it("rejects with an abort error when the signal fires mid-stream", async () => {
    const ctl = new AbortController();
    const seen = vi.fn();
    const { a } = api((_u, init) => streamResponse([frame("token", { content: "x" }), HANG], init.signal));
    const p = a.chat("q", "v".repeat(22), { onToken: (c) => { seen(c); ctl.abort(); } }, ctl.signal);
    await expect(p).rejects.toSatisfy(isAbort);
    expect(seen).toHaveBeenCalledWith("x");
  });
});