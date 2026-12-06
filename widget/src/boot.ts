import { createApi } from "./api";
import { findScript, parseConfig } from "./config";
import { mountWidget, type Widget } from "./ui";
import { getVisitorId } from "./visitor";

export interface AkkharaChatApi {
  open(): void;
  close(): void;
  destroy(): void;
}

type Win = Window & typeof globalThis & { AkkharaChat?: AkkharaChatApi };

/** Reads the snippet, mounts the widget once after DOMContentLoaded and exposes window.AkkharaChat. */
export function boot(win: Win, script?: Element | null): AkkharaChatApi | null {
  if (win.AkkharaChat) return win.AkkharaChat;
  const doc = win.document;
  const cfg = parseConfig(script ?? findScript(doc), win.location.origin);
  if (!cfg) {
    console.warn("[Akkhara] data-bot and data-key are required, and data-base must be an http(s) URL.");
    return null;
  }

  let widget: Widget | null = null;
  let wantOpen = false;
  let dead = false;

  const start = () => {
    if (dead || widget) return;
    const api = createApi({ base: cfg.base, bot: cfg.bot, key: cfg.key });
    widget = mountWidget({ doc, win, api, visitorId: getVisitorId(cfg.bot) });
    if (wantOpen) widget.open();
  };

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start, { once: true });
  else start();

  const api: AkkharaChatApi = {
    open() {
      if (dead) return;
      if (widget) widget.open();
      else wantOpen = true;
    },
    close() {
      wantOpen = false;
      widget?.close();
    },
    destroy() {
      dead = true;
      doc.removeEventListener("DOMContentLoaded", start);
      widget?.destroy();
      widget = null;
    },
  };
  win.AkkharaChat = api;
  return api;
}