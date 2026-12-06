# RAG Studio: publish a bot, paste one snippet (design and API contract)

Status: design agreed 2026-12-06. Decision record: D-30 in `decisions.md`. This file is the single source of truth for the
backend, the widget and the Studio UI; if reality differs, change this file in the same commit.

## 1. What it is

A **bot** is a chatbot built from a chosen set of Ready documents plus a prompt, a look and a list of allowed websites.
The Studio lets you build and test a bot, then copy **one `<script>` line** into any website. The page then shows a chat
bubble that answers from that bot's documents only, with sources.

```html
<script src="https://bots.example.com/public/v1/widget.js" data-bot="BOT_ID" data-key="pk_live_..." async></script>
```

Chosen scope (v1): deployment on a **server** (Docker, HTTPS), **chat bubble snippet only**, protection by **a key per bot,
a list of allowed websites and rate limits**. Public chat page, REST samples and a React component are later phases.

## 2. Architecture

```
Browser on a customer site ──HTTPS──► Caddy (bots.example.com) ──► backend  /public/*  only
You (admin)               ──HTTPS──► Caddy (studio.example.com, basic auth) ──► Next.js ──► backend (internal network)
backend ──► Ollama (same server or GPU box) · SQLite · ChromaDB · uploads
```

- **One backend process.** SQLite and ChromaDB are single-process stores, so the public API lives in the same FastAPI app.
- **Two hosts, one app.** `PUBLIC_HOST` (for example `bots.example.com`) is the public host. A middleware (`PublicHostGate`)
  serves *only* `/public/*` and `/health` when the request `Host` is `PUBLIC_HOST`; everything else gets 404. So even if the
  proxy is misconfigured, the admin API cannot be reached through the public name.
- **Admin protection = the reverse proxy.** The admin host is behind Caddy `basic_auth` (bcrypt hash from the environment).
  No password or session scheme is written in the app (project rule: do not roll your own). The backend admin API is never
  published on a host port in production.
- **Public requests carry no cookies.** Auth is a publishable key in the `X-Bot-Key` header plus the `Origin` header, which
  must be in the bot's allowed list. CSRF therefore does not apply.
- **Rate limits are in memory** (single process): per visitor, per client IP, per-bot daily cap and a global concurrency cap
  for generations (Ollama serves one model at a time). They reset when the backend restarts; this is documented.
- **No tools on public bots** (no internet, no MCP, no calculator). Document text stays fenced as untrusted data. A bot can only
  search its own documents.

## 3. Data model (migration 0004)

| Table | Columns |
|---|---|
| `bots` | id (uuid), name (≤80), slug (unique, `[a-z0-9-]`, ≤60, generated from name), description (≤500), status (`DRAFT` \| `PUBLISHED` \| `DISABLED`), system_prompt (nullable = default bot prompt), chat_model (nullable = global setting), temperature, top_k, welcome_message (≤300), suggested_questions (JSON list, ≤4 items, ≤120 chars), language (`auto` \| `en` \| `km`), show_sources (bool), theme (JSON: `primary_color` `#rrggbb`, `position` `bottom-right` \| `bottom-left`, `title` ≤40, `launcher_label` nullable ≤30), allowed_origins (JSON list), created_at, updated_at |
| `bot_documents` | bot_id → bots (cascade), document_id → documents (cascade); primary key (bot_id, document_id) |
| `bot_keys` | id, bot_id → bots (cascade), prefix (first 12 chars, shown in the UI), key_hash (SHA-256 hex of the full key; keys are 256-bit random so a fast hash is correct), created_at, last_used_at, revoked_at |
| `conversations` | + `bot_id` (nullable, → bots, cascade), + `visitor_id` (nullable, ≤64). Visitor chats are normal conversations with a `bot_id`; the personal list (`GET /conversations`) shows only rows where `bot_id IS NULL`. Playground chats use `visitor_id = "playground"`. |

Key format: `pk_live_` + 43 URL-safe random characters. The full key is returned **once**, when created.
Origins are normalised to `scheme://host[:port]` in lower case; only `http` and `https`; no paths, no wildcards, at most 20.

## 4. Admin API (prefix `/api/v1`, local or behind basic auth)

`Bot` = `{id, name, slug, description, status, system_prompt|null, chat_model|null, temperature, top_k, welcome_message,
suggested_questions[], language, show_sources, theme{primary_color, position, title, launcher_label|null}, allowed_origins[],
document_ids[], keys[{id, prefix, created_at, last_used_at|null, revoked_at|null}], created_at, updated_at}`.

| Method | Path | Notes |
|---|---|---|
| GET | `/bots` | `{items:[{id,name,slug,status,document_count,conversation_count,updated_at}], total}` |
| POST | `/bots` | `{name, description?}` → 201 `Bot` (DRAFT, defaults, no keys) |
| GET | `/bots/{id}` | `Bot` |
| PUT | `/bots/{id}` | Editable fields, all required: `name, description, system_prompt, chat_model, temperature, top_k, welcome_message, suggested_questions, language, show_sources, theme`. 422 `VALIDATION_ERROR`; unknown `chat_model` → `MODEL_NOT_FOUND`. |
| PUT | `/bots/{id}/documents` | `{document_ids: []}` (≤100, all must exist and be READY) → `Bot` |
| PUT | `/bots/{id}/origins` | `{origins: []}` → `Bot`. 422 `INVALID_ORIGIN` with the offending value in `details`. |
| POST | `/bots/{id}/status` | `{status}`. `PUBLISHED` needs ≥1 READY document, ≥1 active key and ≥1 allowed origin, else 422 `BOT_NOT_READY` with `details.missing` (`documents`, `keys`, `origins`). `DISABLED` is the kill switch. |
| POST | `/bots/{id}/keys` | → 201 `{id, key, prefix, created_at}`. At most 5 active keys. |
| DELETE | `/bots/{id}/keys/{key_id}` | → 204. Revokes. |
| DELETE | `/bots/{id}` | → 204. Removes the bot, its keys, its visitor conversations. |
| GET | `/bots/{id}/embed` | `{public_base_url|null, widget_url|null, snippet_template|null}`. The template contains the literal `YOUR_BOT_KEY`; the UI swaps in a freshly created key. Null when `PUBLIC_BASE_URL` is not configured. |
| GET | `/bots/{id}/stats?days=7` | `{days, conversations, messages, unanswered, daily:[{date, messages}]}`. `unanswered` = answers with zero sources (the bot found nothing). |
| GET | `/bots/{id}/conversations?page&size` | Visitor conversations, newest first, playground excluded: `{items:[{id, visitor_label, message_count, last_message_at, unanswered}], total, page, size}`. `visitor_label` is a short non-reversible label (first 6 chars of a hash), never the raw visitor id. |
| GET | `/bots/{id}/conversations/{cid}/messages` | Same shape as the personal messages endpoint. |
| POST | `/bots/{id}/playground/messages` | SSE (same events as personal chat except `tool`). Body `{question, conversation_id?}`; with no `conversation_id` a playground conversation is created and returned in the `metadata` event. Uses the bot's documents, prompt, model, temperature and top_k exactly like the public path, but no key, origin or rate limit. Sources include `cosine_distance` and `chunk_id` so the Retrieval Inspector works. |

New error codes: `BOT_NOT_FOUND` 404, `BOT_NOT_READY` 422, `INVALID_ORIGIN` 422, `INVALID_BOT_KEY` 401,
`BOT_UNAVAILABLE` 403 (draft or disabled), `RATE_LIMITED` 429 (with `Retry-After`), `BOT_BUSY` 503 (with `Retry-After`).

## 5. Public API (prefix `/public/v1`, the only part reachable from the internet)

All public error bodies use the usual envelope and never contain internal details.

| Method | Path | Notes |
|---|---|---|
| GET | `/public/v1/widget.js` | The built widget (`application/javascript`, `Cache-Control: public, max-age=300`). 404 if it was not built. |
| GET | `/public/v1/bots/{bot_id}/config` | Needs `X-Bot-Key` and an allowed `Origin`. Returns `{id, name, welcome_message, suggested_questions, language, show_sources, theme{primary_color, position, title, launcher_label}}`. |
| GET | `/public/v1/bots/{bot_id}/history?visitor_id=` | Last 20 messages of that visitor: `{items:[{role, content}]}`. |
| POST | `/public/v1/bots/{bot_id}/chat` | Body `{question: 1..1000 chars, visitor_id: ^[A-Za-z0-9_-]{16,64}$}`, ≤ 8 KB. SSE: `metadata` `{message_id}`, `token` `{content}`, `sources` `{items:[{label, document_name, page_number}]}` (only when `show_sources`), `done` `{content}` or `error` `{code, message}`. No distances, chunk ids or file paths. |
| OPTIONS | any `/public/v1/bots/{bot_id}/…` | Preflight. `Access-Control-Allow-Origin` is the request origin only if it is in that bot's list. Allowed headers `Content-Type, X-Bot-Key`; methods `GET, POST, OPTIONS`; `Access-Control-Max-Age: 600`. |

Order of checks on every public request (cheapest first; all failures use constant-time key comparison and the same
message for "no such bot" and "wrong key"): bot exists and status is `PUBLISHED` → `Origin` is in the list (a request with
no `Origin` header is refused: this API is for browsers) → key hash matches an active key → rate limits.

Rate limits (settings, defaults): `PUBLIC_RATE_LIMIT_PER_MINUTE=10` per visitor, `PUBLIC_IP_RATE_LIMIT_PER_MINUTE=30` per
client IP, `PUBLIC_DAILY_MESSAGE_CAP=500` per bot, `PUBLIC_MAX_CONCURRENT_GENERATIONS=2`. The client IP is the first
`X-Forwarded-For` hop only when `TRUST_PROXY_HEADERS=true` (set in the production compose file).

Other new settings: `PUBLIC_BASE_URL` (for example `https://bots.example.com`), `PUBLIC_HOST` (for example
`bots.example.com`), `BOT_CONVERSATION_RETENTION_DAYS=30` (0 keeps everything; visitor conversations older than this are deleted
at startup and every 6 hours).

`RequestGuardMiddleware` (the browser-origin guard for unsafe methods on the admin API) exempts `/public/`, because the public
router does its own per-bot origin check.

## 6. Widget (`widget/`, builds to `backend/app/static/widget.js`)

- Vanilla TypeScript, no runtime dependencies, one IIFE file, **under 40 KB gzip**. Shadow DOM, so site CSS cannot break it
  and it cannot break the site.
- Attributes: `data-bot` (required), `data-key` (required), `data-base` (optional, defaults to the script's origin).
- Global: `window.AkkharaChat = { open(), close(), destroy() }`. Mounts once, after DOMContentLoaded.
- Streams with `fetch` + `ReadableStream`; keeps `visitor_id` in `localStorage` (memory fallback); loads history on open.
- **Never `innerHTML` for model text.** Minimal Markdown (paragraphs, bold, italic, inline and fenced code, lists, links) is
  rendered by building DOM nodes; links are `http(s)` only, `rel="noopener noreferrer"`, `target="_blank"`, and show the host.
- States: closed bubble, open panel, welcome message and suggested questions, typing/streaming, sources chips, errors for
  network failure, 429 (shows the wait), wrong key or origin, disabled bot. English and Khmer strings.
- Accessible: button labels, `aria-live` for new answers, Escape closes, focus moves into the panel, `prefers-reduced-motion`.

## 7. Studio UI (`frontend/`)

New sidebar item **Studio** → `/studio` (bot cards, create dialog) and `/studio/[id]` with tabs: **Knowledge** (pick Ready
documents), **Behavior** (prompt, model, temperature, Top-K, welcome message, suggested questions, sources on/off),
**Appearance** (colour, position, title, launcher label, live preview), **Publish** (status, allowed websites, keys, the
snippet with Copy, the server checklist), **Playground** (real chat with the Retrieval Inspector), **Conversations and
stats**. Follows component → action → service; the playground SSE goes through a route handler like personal chat.

## 8. Deployment (`deploy/`, `docs/deployment.md`)

`docker-compose.prod.yml`: `caddy` (80/443, automatic HTTPS), `frontend`, `backend`, optional `ollama` (profile `ollama`; use the
host's Ollama or a GPU box otherwise). Only Caddy publishes ports. Caddy: the admin host requires `basic_auth`; the public
host proxies only `/public/*`. `.env.prod.example` lists every variable. Backups: Settings → Download backup.

## 9. Known limits (v1, stated plainly)

- One server, one Ollama: visitors share it. The concurrency cap returns `BOT_BUSY` instead of queueing without bound.
- Rate-limit counters are in memory and reset on restart.
- Publishable keys are visible in page source by design; the allowed-website list and rate limits are what protect the bot.
  `Origin` can be forged by non-browser clients, so keys must not be treated as secrets.
- Visitor messages are stored (for review and history) and deleted after the retention period.