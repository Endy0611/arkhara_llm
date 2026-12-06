export interface SseEvent {
  event: string;
  data: string;
}

const MAX_BUFFER = 1 << 20;

/** Incremental Server-Sent Events parser: tolerates split chunks, CRLF/CR/LF and junk lines. */
export class SseParser {
  private buf = "";
  private event = "";
  private data: string[] = [];

  feed(chunk: string): SseEvent[] {
    this.buf += chunk;
    const out: SseEvent[] = [];
    let pos = 0;
    const len = this.buf.length;
    for (;;) {
      let i = pos;
      while (i < len && this.buf.charCodeAt(i) !== 10 && this.buf.charCodeAt(i) !== 13) i++;
      if (i >= len) break;
      // A trailing CR may be the first half of CRLF: wait for the next chunk.
      if (this.buf.charCodeAt(i) === 13 && i === len - 1) break;
      const line = this.buf.slice(pos, i);
      pos = this.buf.charCodeAt(i) === 13 && this.buf.charCodeAt(i + 1) === 10 ? i + 2 : i + 1;
      const ev = this.line(line);
      if (ev) out.push(ev);
    }
    this.buf = this.buf.slice(pos);
    if (this.buf.length > MAX_BUFFER) this.buf = ""; // a line this long is not a valid frame
    return out;
  }

  private line(line: string): SseEvent | null {
    if (line === "") {
      if (this.data.length === 0) {
        this.event = "";
        return null;
      }
      const ev = { event: this.event || "message", data: this.data.join("\n") };
      this.event = "";
      this.data = [];
      return ev;
    }
    if (line.charCodeAt(0) === 58) return null; // comment / keep-alive
    const c = line.indexOf(":");
    const field = c === -1 ? line : line.slice(0, c);
    let value = c === -1 ? "" : line.slice(c + 1);
    if (value.charCodeAt(0) === 32) value = value.slice(1);
    if (field === "event") this.event = value;
    else if (field === "data") this.data.push(value);
    return null;
  }
}