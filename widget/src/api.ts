import { SseParser } from "./sse";

export interface Source {
  label: string;
  document_name: string;
  page_number: number | null;
}

export interface BotConfig {
  id: string;
  name: string;
  welcome_message: string;
  suggested_questions: string[];
  language: "auto" | "en" | "km";
  show_sources: boolean;
  theme: unknown;
}

export interface HistoryItem {
  role: "user" | "assistant";
  content: string;
}

export interface ChatHandlers {
  onMetadata?: (messageId: string) => void;
  onToken: (content: string) => void;
  onSources?: (items: Source[]) => void;
  onDone?: (content: string) => void;
}

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
    public retryAfter: number | null = null,
  ) {
    super(code);
    this.name = "ApiError";
  }
}

/** Codes after which the bot cannot be used at all with this key/origin. */
const FATAL = new Set(["INVALID_BOT_KEY", "FORBIDDEN_ORIGIN", "BOT_UNAVAILABLE", "BOT_NOT_FOUND"]);

export function isFatal(e: unknown): boolean {
  return e instanceof ApiError && (FATAL.has(e.code) || e.status === 401 || e.status === 403 || e.status === 404);
}

export function isAbort(e: unknown): boolean {
  return !!e && typeof e === "object" && (e as { name?: string }).name === "AbortError";
}

export interface Api {
  config(signal?: AbortSignal): Promise<BotConfig>;
  history(visitorId: string, signal?: AbortSignal): Promise<HistoryItem[]>;
  chat(question: string, visitorId: string, handlers: ChatHandlers, signal?: AbortSignal): Promise<void>;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

export function parseSources(v: unknown): Source[] {
  const items = obj(v).items;
  if (!Array.isArray(items)) return [];
  const out: Source[] = [];
  for (const raw of items.slice(0, 20)) {
    const it = obj(raw);
    // The backend sends the source number as a JSON number (1, 2, ...); accept a string too.
    const label = typeof it.label === "number" && Number.isFinite(it.label) ? String(it.label) : it.label;
    if (typeof label !== "string" || typeof it.document_name !== "string") continue;
    const page = it.page_number;
    out.push({
      label: label.slice(0, 40),
      document_name: it.document_name.slice(0, 200),
      page_number: typeof page === "number" && Number.isFinite(page) ? page : null,
    });
  }
  return out;
}

function parseConfigBody(v: unknown): BotConfig {
  const r = obj(v);
  const lang = r.language;
  return {
    id: typeof r.id === "string" ? r.id : "",
    name: typeof r.name === "string" ? r.name : "",
    welcome_message: typeof r.welcome_message === "string" ? r.welcome_message.slice(0, 600) : "",
    suggested_questions: Array.isArray(r.suggested_questions)
      ? r.suggested_questions.filter((q): q is string => typeof q === "string" && q.trim() !== "").slice(0, 4).map((q) => q.slice(0, 120))
      : [],
    language: lang === "en" || lang === "km" ? lang : "auto",
    show_sources: r.show_sources === true,
    theme: r.theme,
  };
}

export function createApi(opts: { base: string; bot: string; key: string; fetchImpl?: FetchLike }): Api {
  const root = `${opts.base}/public/v1/bots/${encodeURIComponent(opts.bot)}`;
  const doFetch: FetchLike = opts.fetchImpl ?? ((u, i) => fetch(u, i));

  async function request(path: string, init: RequestInit): Promise<Response> {
    const headers: Record<string, string> = { "X-Bot-Key": opts.key, ...(init.headers as Record<string, string> | undefined) };
    let res: Response;
    try {
      res = await doFetch(root + path, { ...init, headers, credentials: "omit", mode: "cors" });
    } catch (e) {
      if (isAbort(e)) throw e;
      throw new ApiError("NETWORK", 0);
    }
    if (res.ok) return res;
    let code = "HTTP_" + res.status;
    let retry: number | null = null;
    try {
      const body = obj(await res.json());
      const err = obj(body.error);
      if (typeof err.code === "string" && /^[A-Z_]{2,40}$/.test(err.code)) code = err.code;
    } catch {
      /* non-JSON error body */
    }
    const header = parseInt(res.headers.get("Retry-After") || "", 10);
    if (Number.isFinite(header) && header > 0) retry = Math.min(header, 3600);
    throw new ApiError(code, res.status, retry);
  }

  async function json(res: Response): Promise<unknown> {
    try {
      return await res.json();
    } catch {
      throw new ApiError("BAD_RESPONSE", res.status);
    }
  }

  return {
    async config(signal) {
      return parseConfigBody(await json(await request("/config", { method: "GET", signal })));
    },

    async history(visitorId, signal) {
      const res = await request("/history?visitor_id=" + encodeURIComponent(visitorId), { method: "GET", signal });
      const items = obj(await json(res)).items;
      if (!Array.isArray(items)) return [];
      const out: HistoryItem[] = [];
      for (const raw of items.slice(-20)) {
        const it = obj(raw);
        // The backend sends USER / ASSISTANT (same as its other message APIs); accept any letter case.
        const role = typeof it.role === "string" ? it.role.toLowerCase() : "";
        if ((role === "user" || role === "assistant") && typeof it.content === "string") out.push({ role, content: it.content });
      }
      return out;
    },

    async chat(question, visitorId, h, signal) {
      const res = await request("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ question, visitor_id: visitorId }),
        signal,
      });
      const parser = new SseParser();
      const decoder = new TextDecoder();
      let finished = false;

      const handle = (event: string, raw: string) => {
        let data: Record<string, unknown>;
        try {
          data = obj(JSON.parse(raw));
        } catch {
          return; // malformed frame: ignore
        }
        if (event === "metadata") {
          if (typeof data.message_id === "string") h.onMetadata?.(data.message_id);
        } else if (event === "token") {
          if (typeof data.content === "string") h.onToken(data.content);
        } else if (event === "sources") {
          h.onSources?.(parseSources(data));
        } else if (event === "done") {
          finished = true;
          h.onDone?.(typeof data.content === "string" ? data.content : "");
        } else if (event === "error") {
          throw new ApiError(typeof data.code === "string" && /^[A-Z_]{2,40}$/.test(data.code) ? data.code : "STREAM_ERROR", 200);
        }
      };
      const feed = (text: string) => {
        for (const ev of parser.feed(text)) handle(ev.event, ev.data);
      };

      try {
        if (!res.body) {
          feed(await res.text());
        } else {
          const reader = res.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            feed(decoder.decode(value, { stream: true }));
            if (finished) {
              void reader.cancel().catch(() => undefined);
              break;
            }
          }
          feed(decoder.decode());
        }
      } catch (e) {
        if (e instanceof ApiError || isAbort(e)) throw e;
        throw new ApiError("NETWORK", 0);
      }
      if (!finished) throw new ApiError("STREAM_INTERRUPTED", 0);
    },
  };
}