import { createApi, type Api } from "../src/api";
import { mountWidget, type Widget } from "../src/ui";

export const BASE = "https://bots.example.com";
export const KEY = "pk_live_TESTKEY0123456789";
export const HANG = Symbol("hang");

export const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** An SSE Response made of the given text parts; HANG parks the stream until the request is aborted. */
export function streamResponse(parts: (string | typeof HANG)[], signal?: AbortSignal | null, status = 200): Response {
  const enc = new TextEncoder();
  let i = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(ctrl) {
      if (i >= parts.length) {
        ctrl.close();
        return;
      }
      const part = parts[i++]!;
      if (part === HANG) {
        return new Promise<void>((_, reject) => {
          const fail = () => {
            const err = new DOMException("Aborted", "AbortError");
            ctrl.error(err);
            reject(err);
          };
          if (signal?.aborted) fail();
          else signal?.addEventListener("abort", fail);
        }).catch(() => undefined);
      }
      ctrl.enqueue(enc.encode(part));
      return;
    },
  });
  return new Response(stream, { status, headers: { "Content-Type": "text/event-stream" } });
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

export const errorBody = (code: string, status: number, headers: Record<string, string> = {}) =>
  json({ error: { code, message: "internal detail that must never be shown: /srv/app/secret.py" } }, status, headers);

export const CONFIG = {
  id: "bot1",
  name: "Docs Bot",
  welcome_message: "Hi! Ask me about the **docs**.",
  suggested_questions: ["What is Akkhara?", "How do I upload?"],
  language: "en",
  show_sources: true,
  theme: { primary_color: "#3b9ad9", position: "bottom-right", title: "Docs Bot", launcher_label: null },
};

export type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

export function setup(handler: Handler, config: Record<string, unknown> = CONFIG) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    if (url.includes("/config")) return json(config);
    if (url.includes("/history")) return json({ items: [] });
    return handler(url, init);
  };
  return { calls, fetchImpl };
}

export function mount(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>, visitorId = "v".repeat(22)): { widget: Widget; api: Api; root: ShadowRoot } {
  const api = createApi({ base: BASE, bot: "bot1", key: KEY, fetchImpl });
  const widget = mountWidget({ doc: document, win: window, api, visitorId });
  return { widget, api, root: widget.host.shadowRoot! };
}

export const q = <T extends Element = HTMLElement>(root: ParentNode, sel: string) => root.querySelector(sel) as T;
export const launcher = (root: ParentNode) => q<HTMLButtonElement>(root, ".launcher");
export const input = (root: ParentNode) => q<HTMLTextAreaElement>(root, "textarea");

export function ask(root: ShadowRoot, text: string): void {
  const el = input(root);
  el.value = text;
  q<HTMLFormElement>(root, "form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
}