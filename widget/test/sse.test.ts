import { describe, expect, it } from "vitest";
import { SseParser } from "../src/sse";

describe("SseParser", () => {
  it("parses two events in one chunk", () => {
    const p = new SseParser();
    const out = p.feed('event: token\ndata: {"content":"a"}\n\nevent: done\ndata: {"content":"a"}\n\n');
    expect(out.map((e) => e.event)).toEqual(["token", "done"]);
    expect(JSON.parse(out[0]!.data)).toEqual({ content: "a" });
  });

  it("handles frames split at arbitrary byte positions", () => {
    const text = 'event: token\ndata: {"content":"hello"}\n\n';
    for (let cut = 1; cut < text.length; cut++) {
      const p = new SseParser();
      const out = [...p.feed(text.slice(0, cut)), ...p.feed(text.slice(cut))];
      expect(out).toEqual([{ event: "token", data: '{"content":"hello"}' }]);
    }
  });

  it("handles CRLF, lone CR and a CRLF split across chunks", () => {
    const p = new SseParser();
    expect(p.feed("event: token\r\ndata: 1\r\n\r\n")).toEqual([{ event: "token", data: "1" }]);
    expect(p.feed("event: token\rdata: 2\r\r")).toEqual([]); // trailing CR is held: it may be half of a CRLF
    expect(p.feed("x\n")).toEqual([{ event: "token", data: "2" }]);
    const q = new SseParser();
    expect([...q.feed("event: token\r"), ...q.feed("\ndata: 3\r"), ...q.feed("\n\r"), ...q.feed("\n")]).toEqual([{ event: "token", data: "3" }]);
  });

  it("joins multi-line data, ignores comments and unknown fields", () => {
    const p = new SseParser();
    const out = p.feed(": keep-alive\nid: 7\nretry: 100\nevent: token\ndata: a\ndata: b\n\n");
    expect(out).toEqual([{ event: "token", data: "a\nb" }]);
  });

  it("defaults the event name and accepts data without a space", () => {
    expect(new SseParser().feed("data:x\n\n")).toEqual([{ event: "message", data: "x" }]);
  });

  it("survives malformed lines and never emits an unterminated frame", () => {
    const p = new SseParser();
    expect(p.feed("garbage without colon\n\n\n\n")).toEqual([]);
    expect(p.feed("event: token\ndata: pending")).toEqual([]);
    expect(p.feed("\n\n")).toEqual([{ event: "token", data: "pending" }]);
  });

  it("drops a pathological line without a terminator instead of growing forever", () => {
    const p = new SseParser();
    expect(p.feed("data: " + "x".repeat(2 * 1024 * 1024))).toEqual([]);
    expect(p.feed("\n\ndata: ok\n\n")).toEqual([{ event: "message", data: "ok" }]);
  });
});