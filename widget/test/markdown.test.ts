import { describe, expect, it } from "vitest";
import { MAX_INPUT, renderMarkdown, safeUrl, tidyCitations } from "../src/markdown";

const ALLOWED = new Set(["P", "STRONG", "EM", "CODE", "PRE", "UL", "OL", "LI", "A", "SPAN", "BR"]);

function render(md: string): HTMLElement {
  const div = document.createElement("div");
  div.appendChild(renderMarkdown(md, document));
  return div;
}

/** Whatever the input, the output may only contain these tags and no event/style attributes. */
function assertSafe(div: HTMLElement): void {
  for (const el of Array.from(div.querySelectorAll("*"))) {
    expect(ALLOWED.has(el.tagName)).toBe(true);
    for (const a of Array.from(el.attributes)) {
      expect(a.name.startsWith("on")).toBe(false);
      expect(["href", "target", "rel", "class", "start"]).toContain(a.name);
    }
    if (el.tagName === "A") expect((el as HTMLAnchorElement).getAttribute("href")).toMatch(/^https?:\/\//);
  }
}

describe("basic markdown", () => {
  it("renders paragraphs, bold, italic and inline code", () => {
    const d = render("Hello **bold** and *italic* with `code`.\n\nSecond paragraph.");
    expect(d.querySelectorAll("p")).toHaveLength(2);
    expect(d.querySelector("strong")?.textContent).toBe("bold");
    expect(d.querySelector("em")?.textContent).toBe("italic");
    expect(d.querySelector("code")?.textContent).toBe("code");
  });

  it("renders lists", () => {
    const d = render("- one\n- two *x*\n\n3. three\n4. four");
    expect(d.querySelectorAll("ul > li")).toHaveLength(2);
    const ol = d.querySelector("ol") as HTMLOListElement;
    expect(ol.querySelectorAll("li")).toHaveLength(2);
    expect(ol.start).toBe(3);
  });

  it("renders fenced code literally", () => {
    const d = render("```js\nconst a = '<b>x</b>';\n**not bold**\n```\nafter");
    expect(d.querySelector("pre code")?.textContent).toBe("const a = '<b>x</b>';\n**not bold**");
    expect(d.querySelector("b")).toBeNull();
    expect(d.querySelector("strong")).toBeNull();
    expect(d.textContent).toContain("after");
  });

  it("renders an unterminated fence to the end", () => {
    expect(render("```\nabc").querySelector("pre code")?.textContent).toBe("abc");
  });

  it("keeps single line breaks and escapes", () => {
    const d = render("line1\nline2 \\*not italic\\*");
    expect(d.querySelectorAll("br")).toHaveLength(1);
    expect(d.querySelector("em")).toBeNull();
    expect(d.textContent).toContain("*not italic*");
  });

  it("renders headings as bold text", () => {
    expect(render("## Title").querySelector("p > strong")?.textContent).toBe("Title");
  });

  it("handles empty and non-string input", () => {
    expect(render("").childNodes).toHaveLength(0);
    expect(render(undefined as unknown as string).childNodes).toHaveLength(0);
  });
});

describe("links", () => {
  it("renders https links with safe attributes and the visible host", () => {
    const d = render("See [the docs](https://example.com/a?b=1#c) now");
    const a = d.querySelector("a") as HTMLAnchorElement;
    expect(a.href).toBe("https://example.com/a?b=1#c");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    expect(a.textContent).toBe("the docs");
    expect(d.querySelector(".host")?.textContent).toBe(" (example.com)");
  });

  it("shows the host of IDN look-alikes in punycode", () => {
    const d = render("[bank](https://\u0430pple.com/login)");
    expect(d.querySelector(".host")?.textContent).toContain("xn--");
  });

  it("does not repeat the host when the label already is the host", () => {
    expect(render("[example.com](https://example.com)").querySelector(".host")).toBeNull();
  });

  const hostile = [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    "\u200bjavascript:alert(1)",
    "\u0000javascript:alert(1)",
    "j\u00advascript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
    "DATA:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "//evil.example/x",
    "\\\\evil.example\\x",
    "https:\\\\evil.example",
    "http:evil.example",
    "https:///evil.example",
    "https://user:pass@evil.example",
    "https://exa mple.com",
    "https://example.com\u2028x",
    "file:///etc/passwd",
    "ftp://example.com",
    "/relative/path",
    "",
  ];

  it.each(hostile)("rejects %j", (url) => {
    expect(safeUrl(url)).toBeNull();
    const d = render(`[click](${url})`);
    expect(d.querySelector("a")).toBeNull();
    assertSafe(d);
  });

  it("accepts plain http and https", () => {
    expect(safeUrl("http://example.com")?.protocol).toBe("http:");
    expect(safeUrl("HTTPS://Example.com/x")?.hostname).toBe("example.com");
  });

  it("does not render nested links", () => {
    const d = render("[a [b](https://x.test) c](https://y.test)");
    assertSafe(d);
    expect(d.querySelectorAll("a").length).toBeLessThanOrEqual(1);
  });

  it("never renders images and shows their source as plain text", () => {
    const d = render("![alt](https://example.com/a.png) and ![x](javascript:alert(1))");
    expect(d.querySelector("img")).toBeNull();
    expect(d.querySelector("a")).toBeNull();
    expect(d.textContent).toContain("![alt](https://example.com/a.png)");
  });
});

describe("XSS payloads stay inert text", () => {
  const payloads = [
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "<svg onload=alert(1)>",
    "<iframe src=javascript:alert(1)></iframe>",
    "<a href=\"javascript:alert(1)\">x</a>",
    "<div style=\"background:url(javascript:alert(1))\">x</div>",
    "<scr<script>ipt>alert(1)</scr</script>ipt>",
    "&lt;script&gt;alert(1)&lt;/script&gt;",
    "**<img src=x onerror=alert(1)>**",
    "*<script>alert(1)</script>*",
    "`<script>alert(1)</script>`",
    "- <img src=x onerror=alert(1)>",
    "[<img src=x onerror=alert(1)>](https://example.com)",
    "[x](https://example.com\"onmouseover=\"alert(1))",
    "[x](https://example.com/<script>)",
    "<!-- --><script>alert(1)</script>",
    "<math><mtext></form><form><mglyph><style></math><img src onerror=alert(1)>",
  ];

  it.each(payloads)("renders %j as text only", (p) => {
    const d = render(p);
    assertSafe(d);
    expect(d.querySelector("script,img,iframe,svg,style,form,math,div")).toBeNull();
  });

  it("shows the markup literally rather than interpreting it", () => {
    expect(render("<script>alert(1)</script>").textContent).toBe("<script>alert(1)</script>");
    expect(render("&lt;b&gt;").textContent).toBe("&lt;b&gt;");
  });

  it("keeps nested markup inside the allowed tag set", () => {
    const d = render("**bold *it `c` [l](https://a.test)* end**\n\n- *a **b** c*\n- [**x**](https://b.test)");
    assertSafe(d);
    expect(d.querySelectorAll("a")).toHaveLength(2);
  });
});

describe("limits", () => {
  const timed = (md: string) => {
    const t0 = performance.now();
    const d = render(md);
    const ms = performance.now() - t0;
    assertSafe(d);
    return { d, ms };
  };

  it("caps absurdly long input", () => {
    const { d } = timed("a".repeat(MAX_INPUT * 5));
    expect(d.textContent!.length).toBeLessThanOrEqual(MAX_INPUT);
  });

  it.each([
    ["stars", "*".repeat(50000)],
    ["open brackets", "[".repeat(50000)],
    ["unclosed links", "[a](".repeat(10000)],
    ["unclosed images", "![a](".repeat(10000)],
    ["backticks", "`".repeat(50000)],
    ["alternating", "**a *b `c [d ".repeat(4000)],
    ["bold openers", "**a".repeat(15000)],
    ["nested lists", "- ".repeat(10000)],
    ["many fences", "```\n".repeat(5000)],
    ["spaces", " ".repeat(30000) + "x"],
    ["long numbers", "1234567890.".repeat(5000)],
  ])("renders pathological input quickly: %s", (_name, s) => {
    const { ms } = timed(s);
    expect(ms).toBeLessThan(1500);
  });
});
describe("citation markers", () => {
  it("shows the model''s [SOURCE n] syntax as a compact [n]", () => {
    expect(tidyCitations("Yes [SOURCE 1] and [ source 12 ].")).toBe("Yes [1] and [12].");
    expect(tidyCitations("A [SOURCES] B [SOURCE x]")).toBe("A [SOURCES] B [SOURCE x]");
    expect(render("Done [SOURCE 2].").textContent).toBe("Done [2].");
  });
});