// Minimal, safe Markdown -> DOM renderer. Model text is untrusted: nodes are built with
// createElement/textContent only, never by parsing markup. Parsing is linear with a work budget.

export const MAX_INPUT = 20000;
const BUDGET = 3000;
const MAX_DEPTH = 4;
const ESCAPABLE = "\\`*[]()!#_-+.";
// Whitespace, control, bidi and invisible characters, plus backslash: never allowed inside a URL.
const BAD_URL_CHARS = /[\u0000-\u0020\u007f-\u009f\u00a0\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\ufeff\\]/;

interface Ctx {
  doc: Document;
  budget: number;
}

/** Returns a parsed URL only for plain http(s) links; everything else is rejected. */
export function safeUrl(raw: string): URL | null {
  const s = raw.trim();
  if (!s || s.length > 2048 || BAD_URL_CHARS.test(s)) return null;
  if (!/^https?:\/\/[^/?#]/i.test(s)) return null; // also rejects protocol-relative and javascript:/data:
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname || u.username || u.password) return null;
    return u;
  } catch {
    return null;
  }
}

function isSpace(ch: string | undefined): boolean {
  return ch === undefined || ch === " " || ch === "\t" || ch === "\n";
}

function addText(parent: Node, text: string, doc: Document): void {
  const parts = text.split("\n");
  parts.forEach((p, i) => {
    if (i > 0) parent.appendChild(doc.createElement("br"));
    if (p) parent.appendChild(doc.createTextNode(p));
  });
}

function inline(parent: Node, s: string, ctx: Ctx, depth: number, inLink: boolean): void {
  const { doc } = ctx;
  let buf = "";
  let i = 0;
  const n = s.length;
  const flush = () => {
    if (buf) addText(parent, buf, doc);
    buf = "";
  };
  while (i < n) {
    const c = s[i]!;
    if (c === "\\" && i + 1 < n && ESCAPABLE.indexOf(s[i + 1]!) >= 0) {
      buf += s[i + 1];
      i += 2;
      continue;
    }
    if (ctx.budget > 0) {
      if (c === "`") {
        ctx.budget--;
        const j = s.indexOf("`", i + 1);
        if (j > i + 1) {
          flush();
          const code = doc.createElement("code");
          code.textContent = s.slice(i + 1, j);
          parent.appendChild(code);
          i = j + 1;
          continue;
        }
      } else if (c === "*" && depth < MAX_DEPTH) {
        ctx.budget--;
        const dbl = s[i + 1] === "*";
        const mark = dbl ? "**" : "*";
        const start = i + mark.length;
        const j = s.indexOf(mark, start);
        if (j > start && !isSpace(s[start]) && !isSpace(s[j - 1])) {
          flush();
          const el = doc.createElement(dbl ? "strong" : "em");
          inline(el, s.slice(start, j), ctx, depth + 1, inLink);
          parent.appendChild(el);
          i = j + mark.length;
          continue;
        }
      } else if (c === "[" || (c === "!" && s[i + 1] === "[")) {
        ctx.budget--;
        const image = c === "!";
        const open = image ? i + 1 : i;
        const close = s.indexOf("]", open + 1);
        const end = close > 0 && s[close + 1] === "(" ? s.indexOf(")", close + 2) : -1;
        if (end > 0 && !(inLink && !image)) {
          const label = s.slice(open + 1, close);
          if (image) {
            buf += s.slice(i, end + 1); // images are never rendered: keep the source as plain text
          } else {
            flush();
            const url = safeUrl(s.slice(close + 2, end));
            if (url) parent.appendChild(link(url, label, ctx, depth));
            else inline(parent, label, ctx, depth + 1, true);
          }
          i = end + 1;
          continue;
        }
      }
    }
    buf += c;
    i++;
  }
  flush();
}

function link(url: URL, label: string, ctx: Ctx, depth: number): HTMLElement {
  const { doc } = ctx;
  const wrap = doc.createElement("span");
  const a = doc.createElement("a");
  a.href = url.href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  inline(a, label, ctx, depth + 1, true);
  const shown = (a.textContent || "").trim();
  if (!shown) a.textContent = url.host;
  wrap.appendChild(a);
  if (shown.toLowerCase() !== url.host.toLowerCase() && shown.toLowerCase() !== url.href.toLowerCase()) {
    const host = doc.createElement("span");
    host.className = "host";
    host.textContent = " (" + url.host + ")";
    wrap.appendChild(host);
  }
  return wrap;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const ITEM = /^ {0,3}(?:([-*+])|(\d{1,9})[.)])[ \t]+(.*)$/;
const HEADING = /^ {0,3}#{1,6}[ \t]+(.*)$/;

function startsBlock(line: string): boolean {
  return FENCE.test(line) || ITEM.test(line) || HEADING.test(line);
}

/** "[SOURCE 2]" is the model's citation syntax. Visitors see a compact "[2]" that matches the numbered source chips. */
export function tidyCitations(text: string): string {
  return text.replace(/\[\s*SOURCE\s+(\d{1,3})\s*\]/gi, "[$1]");
}

export function renderMarkdown(source: string, doc: Document): DocumentFragment {
  if (typeof source === "string") source = tidyCitations(source); // never throw on odd input
  const frag = doc.createDocumentFragment();
  let text = String(source ?? "");
  if (text.length > MAX_INPUT) text = text.slice(0, MAX_INPUT);
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const ctx: Ctx = { doc, budget: BUDGET };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trim() === "") {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1]!;
      const body: string[] = [];
      i++;
      while (i < lines.length) {
        const t = lines[i]!.trim();
        if (t.length >= marker.length && t[0] === marker[0] && t.split(marker[0]!).join("") === "") {
          i++;
          break;
        }
        body.push(lines[i]!);
        i++;
      }
      const pre = doc.createElement("pre");
      const code = doc.createElement("code");
      code.textContent = body.join("\n");
      pre.appendChild(code);
      frag.appendChild(pre);
      continue;
    }
    const item = ITEM.exec(line);
    if (item) {
      const ordered = item[2] !== undefined;
      const list = doc.createElement(ordered ? "ol" : "ul");
      if (ordered && parseInt(item[2]!, 10) !== 1) (list as HTMLOListElement).start = parseInt(item[2]!, 10);
      let current: string[] = [];
      const flushItem = () => {
        const li = doc.createElement("li");
        inline(li, current.join("\n"), ctx, 0, false);
        list.appendChild(li);
      };
      let first = true;
      while (i < lines.length) {
        const m = ITEM.exec(lines[i]!);
        if (m && (m[2] !== undefined) === ordered) {
          if (!first) flushItem();
          first = false;
          current = [m[3]!];
          i++;
        } else if (!first && lines[i]!.trim() !== "" && /^ {2,}/.test(lines[i]!) && !m) {
          current.push(lines[i]!.trim());
          i++;
        } else break;
      }
      flushItem();
      frag.appendChild(list);
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const p = doc.createElement("p");
      const strong = doc.createElement("strong");
      inline(strong, heading[1]!.replace(/[ \t]+#+[ \t]*$/, ""), ctx, 1, false);
      p.appendChild(strong);
      frag.appendChild(p);
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() !== "" && (para.length === 0 || !startsBlock(lines[i]!))) {
      para.push(lines[i]!.trim());
      i++;
    }
    const p = doc.createElement("p");
    inline(p, para.join("\n"), ctx, 0, false);
    frag.appendChild(p);
  }
  return frag;
}