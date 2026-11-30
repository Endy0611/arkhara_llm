import type { StreamEvent } from "@/types/conversation";

const KNOWN = new Set(["metadata", "token", "tool", "sources", "done", "error", "cancelled"]);

export type ParsedFrame = StreamEvent | { event: "malformed"; raw: string };

/** Incremental SSE parser. Feed decoded text chunks; returns complete events. */
export class SseParser {
  private buffer = "";

  push(chunk: string): ParsedFrame[] {
    this.buffer += chunk.replace(/\r\n?/g, "\n");
    const frames: ParsedFrame[] = [];
    let boundary = this.buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const raw = this.buffer.slice(0, boundary);
      this.buffer = this.buffer.slice(boundary + 2);
      const frame = parseFrame(raw);
      if (frame) frames.push(frame);
      boundary = this.buffer.indexOf("\n\n");
    }
    return frames;
  }

  /** Text left without a closing blank line (an interrupted frame). */
  get pending(): string {
    return this.buffer;
  }
}

export function parseFrame(raw: string): ParsedFrame | null {
  let event = "message";
  const data: string[] = [];
  for (const line of raw.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  if (!data.length && event === "message") return null;
  if (!KNOWN.has(event)) return { event: "malformed", raw };
  try {
    const parsed: unknown = JSON.parse(data.join("\n"));
    if (typeof parsed !== "object" || parsed === null) return { event: "malformed", raw };
    return { event, data: parsed } as StreamEvent;
  } catch {
    return { event: "malformed", raw };
  }
}
