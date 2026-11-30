import { describe, expect, it } from "vitest";

import { SseParser, parseFrame } from "@/lib/sse";

describe("SseParser", () => {
  it("parses complete frames split across chunks", () => {
    const parser = new SseParser();
    expect(parser.push('event: token\ndata: {"con')).toEqual([]);
    expect(parser.push('tent":"Hi"}\n\nevent: token\ndata: {"content":" there"}\n\n')).toEqual([
      { event: "token", data: { content: "Hi" } },
      { event: "token", data: { content: " there" } },
    ]);
    expect(parser.pending).toBe("");
  });

  it("handles CRLF line endings", () => {
    const parser = new SseParser();
    expect(parser.push('event: done\r\ndata: {"status":"COMPLETE","content":"x","invalid_citations":[]}\r\n\r\n')).toEqual([
      { event: "done", data: { status: "COMPLETE", content: "x", invalid_citations: [] } },
    ]);
  });

  it("flags malformed JSON and unknown events instead of throwing", () => {
    expect(parseFrame("event: token\ndata: {not json")).toMatchObject({ event: "malformed" });
    expect(parseFrame('event: weird\ndata: {"a":1}')).toMatchObject({ event: "malformed" });
    expect(parseFrame('event: token\ndata: "just a string"')).toMatchObject({ event: "malformed" });
  });

  it("ignores comments and empty frames", () => {
    expect(parseFrame(": keep-alive")).toBeNull();
  });

  it("keeps an interrupted frame pending", () => {
    const parser = new SseParser();
    parser.push('event: token\ndata: {"content":"a"}');
    expect(parser.pending).toContain("event: token");
  });
});
