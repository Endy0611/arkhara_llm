export interface WidgetConfig {
  bot: string;
  key: string;
  base: string;
}

const BOT_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Normalise an http(s) base URL (no trailing slash). Returns null when it is not usable. */
export function cleanBase(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.username || u.password || u.search || u.hash) return null;
    return (u.origin + u.pathname).replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** Read data-bot, data-key and data-base from the snippet's script tag. */
export function parseConfig(script: Element | null, fallbackOrigin: string): WidgetConfig | null {
  if (!script) return null;
  const bot = (script.getAttribute("data-bot") || "").trim();
  const key = (script.getAttribute("data-key") || "").trim();
  if (!BOT_ID.test(bot) || !key || key.length > 200) return null;

  let base: string | null = null;
  const explicit = script.getAttribute("data-base");
  if (explicit && explicit.trim()) {
    base = cleanBase(explicit);
    if (!base) return null;
  } else {
    const src = script.getAttribute("src");
    if (src) {
      try {
        base = cleanBase(new URL(src, fallbackOrigin).origin);
      } catch {
        base = null;
      }
    }
    if (!base) base = cleanBase(fallbackOrigin);
  }
  if (!base) return null;
  return { bot, key, base };
}

/** The snippet's own script tag: document.currentScript while it runs, else the first matching tag. */
export function findScript(doc: Document): Element | null {
  const cur = doc.currentScript;
  if (cur && cur.hasAttribute("data-bot")) return cur;
  return doc.querySelector("script[data-bot][data-key]");
}