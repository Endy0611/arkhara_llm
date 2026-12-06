# Decisions

Each entry: decision, then the reason.

**D-1. Chat streaming (SSE) and Stop go through a Next.js route handler** (spec 0.3, exception 1).
Server actions can't stream tokens or be aborted. `app/api/chat/[conversationId]/stream/route.ts` and `app/api/messages/[messageId]/regenerate/route.ts` validate input and pass the FastAPI SSE body through untouched. `hooks/use-chat-stream.ts` uses `fetch` + `ReadableStream` + `AbortController`. They are the only non-action paths to the backend, and they still use `services/` for URLs.
Stop works in two steps. It first calls `cancelGenerationAction` (POST `/messages/{id}/cancel`), and the backend ends the stream with a `cancelled` event, keeping the partial text. If the stream is still open after 1.5 s, the request is aborted; the backend detects the disconnect and also stores the message as `CANCELLED`.

**D-2. Uploads: a server action with "Uploading...", then status polling, never a fake percentage** (spec 0.3, exception 2).
Server actions can't report byte progress. `serverActions.bodySizeLimit` is `110mb` (5 × 20 MB plus multipart overhead). After upload, document status is polled every 2 s while any document is `PROCESSING`.

**D-3. Error codes added to spec Part 17**
`VALIDATION_ERROR` (422), `NOT_FOUND` (404 route), `METHOD_NOT_ALLOWED`, `INTERNAL_ERROR` (500), `DOCUMENT_BUSY` (409, reprocess/delete while processing), `MESSAGE_NOT_FOUND`, `MESSAGE_BUSY`, `NO_READY_DOCUMENTS`. Without them, failures would be mislabeled with a domain code that doesn't fit. Frontend-only codes: `BACKEND_UNAVAILABLE`, `CONFIGURATION_ERROR`, `STREAM_INTERRUPTED`.

**D-4. `message_sources.chunk_id` has no foreign key**
The snapshot (document name, page, excerpt, distance) must survive a reprocess, which replaces chunk rows. `document_id` keeps its FK with `ON DELETE CASCADE`, so deleting a document removes its source records (spec 5.2).

**D-5. Relative storage paths resolve against `backend/`**
`./storage/...` from the spec's `.env.example` then works no matter where the server is started. In Docker, storage is mounted at `/app/storage`.

**D-6. Restart recovery also covers messages**
On startup, `PROCESSING` documents become `FAILED` (spec), and `GENERATING` messages become `FAILED` with their partial content kept. An interrupted stream is never shown as complete (spec 9.4).

**D-7. Token counts are estimates**
No Qwen or EmbeddingGemma tokenizer is bundled. The count is `ceil(chars / 4)`; chunk size and overlap are character budgets derived from it, and the UI labels them "estimated".

**D-8. EmbeddingGemma task prompts**
Documents are embedded as `title: none | text: …` and queries as `task: search result | query: …`, the model's documented retrieval format. Both prefixes are configurable (`EMBEDDING_*_PREFIX`) and can be set empty for other models.

**D-9. Retrieval run stored on the assistant message**
Extra nullable columns on `messages` (`parent_message_id`, `document_scope`, `document_ids`, `top_k`, `embedding_model`, `retrieval_duration_ms`, `error_code`) instead of a seventh table. The Inspector and Regenerate both need them, and they are 1:1 with the answer.

**D-10. Prompt-injection hardening**
System instructions are in the system turn. Retrieved text is fenced between `<<<CONTEXT>>>` and `<<<END CONTEXT>>>`, and fence tokens inside documents are neutralized. Citation labels the backend never supplied are removed from the stored answer, and the `done` event carries the cleaned text. Markdown rendering allows no raw HTML and no remote images.

**D-11. No conversation history in the prompt** (superseded by D-23)
The spec's prompt structure contains only the system prompt, retrieved context and question, and long-term memory is out of scope. Each question is answered from retrieval alone.

**D-12. Qwen 3 thinking: `OLLAMA_THINK=auto`** (changed 2026-11-30 after a live run).
- **What was wrong:** the first version forced `think=false` for speed. Live testing showed some builds (`qwen3:4b`) ignore it and print their chain-of-thought into the answer, ending with a closing think tag.
- **auto (default):** models that report the `thinking` capability get `think=true`, so Ollama puts the reasoning in a separate field that is never shown. Other models are left alone. The "Thinking..." indicator covers the wait.
- **true / false:** these force the option. With `false`, a thinking-capable model's round is buffered and everything up to the last closing think tag is stripped (`strip_leaked_reasoning`), so reasoning never reaches the answer. The cost is that such a model does not stream token by token.
- **Old values:** `1`, `0`, `yes` and `no` are still accepted.

**D-13. Frontend libraries**
- `next-themes`: the dark/light switch documented by shadcn.
- `vitest`, `@testing-library/*` and `jsdom@27`: jsdom 28+ needs Node ≥ 22.22, and this machine has 22.14.
- `sileo` 0.1.6: toasts, imported only in `lib/toast.ts`.
- No Zustand: there is no shared client state the query cache doesn't already cover.
- `geist` (Geist Sans and Mono): the font files ship inside the npm package and are bundled with `next/font/local`, so nothing is fetched from Google at build or run time.
- UI palette (2026-11-29 redesign): cool gray surfaces, light blue `--primary`, light orange `--highlight`, mostly used as low-opacity tints. The sidebar uses shadcn's `inset` variant with `collapsible="icon"`; the top bar holds the collapse button (Ctrl/Cmd+B).

**D-14. Spring-era `.claude/rules` don't apply**
Spec Part 0 wins: FastAPI, no auth. The mapping is in `docs/spec/foundation/rules.md`.

**D-16. Upload response is a per-file list.** Spec 12.2 shows a single object, but uploads accept 1–5 files. The endpoint returns 200 with `items[]` (each item has the spec fields `id, filename, status, message`, plus `error_code`) and `accepted`/`rejected` counts. One bad file then doesn't hide the files that succeeded.

**D-17. Extra endpoint `POST /messages/{id}/cancel`.** Needed for Stop (D-1). It doesn't depend on the client disconnect reaching the backend through the Next.js proxy.

**D-18. Local-only hardening (security review, 2026-11-29).** There is no auth by design, so:
- Docker publishes ports on 127.0.0.1 only.
- `TrustedHostMiddleware` restricts Host headers (`ALLOWED_HOSTS`), which blocks DNS rebinding.
- `RequestGuardMiddleware` rejects POST/PUT/PATCH/DELETE whose browser `Origin` isn't in `CORS_ORIGINS` (403 `FORBIDDEN_ORIGIN`), which stops other websites from uploading or deleting. It also caps request bodies while streaming (413).
- PDFs over `MAX_PDF_PAGES` are rejected.
- `[SOURCE n]` patterns inside document text are rewritten so documents can't impersonate a source header.
- Links in model output must be http(s) and always show their host.

Run uvicorn with `--host 127.0.0.1` locally. `0.0.0.0` exposes the unauthenticated API to your network.

**D-19. Tool calling and MCP (scope change, 2026-11-29, requested by the user).**
The spec listed tool calling and web search as out of scope. The user asked for them, and chose opt-in tools:
- **Local tools, on by default:** calculator (AST-checked, no `eval`), date and time, and the document list. Plus MCP servers marked `"internet": false`.
- **Internet tools, off by default:** news search (RSS, parsed with `defusedxml`) and web page reading. A Settings switch turns them on. The chat marks every online call, and the model is never offered them while the switch is off.
- **MCP servers:** read from `backend/mcp_servers.json` (Claude Desktop format, gitignored), never from the browser, so a web page cannot add a command to run. A server is treated as online unless it is marked `"internet": false`. `mcp_client_service.py` is the only module that imports the MCP SDK.
- **Tool loop:** at most `MAX_TOOL_ROUNDS` rounds (4). The last round offers no tools, so the model has to answer. Each call has a timeout and a size cap, and its result goes back fenced as untrusted data (`<<<TOOL RESULT>>>`). Every call streams as a `tool` SSE event and is stored in `messages.tool_calls` (migration 0002).
- **Web safety:** only http(s); private, loopback, link-local and metadata addresses are rejected, and every redirect is re-checked; 1 MB download cap; no proxy env. Known gap: DNS could change between the check and the connection (DNS rebinding).
- **Model requirement:** Ollama's `show` capabilities decide whether tools are offered. Models without `tools` (for example `gemma3:4b`) answer from documents only, and the UI explains why.
- **No documents:** with tools available, chat works even when no PDF is Ready (scope `all`). Without tools the old `NO_READY_DOCUMENTS` behaviour stays.
- **Tool calls written as text:** some models, such as `qwen2.5-coder`, write tool calls as JSON text instead of Ollama's `tool_calls`. The adapter handles this (found in the live test).
  - Output that starts like a call is held back and parsed.
  - A call written after some prose is detected at the end of the round and removed from the answer.
  - It only counts as a call if every object names an offered tool, so normal JSON answers are left alone.

**D-20. Product name អក្ខរា (Akkhara).** The user renamed the product from "DocuChat Local". Internal identifiers (`docuchat.db`, the Docker volume, the Chroma collection) keep their old names so existing data still loads. The font stack falls back to Noto Sans Khmer, Khmer UI or Leelawadee UI, because Geist has no Khmer glyphs. A settings row saved before the rename keeps its old system prompt until you edit it.

**D-21. Khmer-aware chunking.**
- Sentences also break after `។` or `៕`, with or without a following space.
- Words also break on U+200B, the zero-width space Khmer text uses between words.
- The overlap tail starts at one of those boundaries.
- The hard split still guarantees no chunk goes over its budget.
- Documents indexed earlier keep their old chunks until you reprocess them.

**D-22. Hybrid search (vector + keyword), `HYBRID_SEARCH=true`.**
- **Keyword index:** an FTS5 table `document_chunks_fts` with the `trigram` tokenizer (migration 0003), so it works for Khmer and English. Triggers keep it in sync, and existing chunks were backfilled.
- **Ranking:** retrieval takes `top_k × 2` vector candidates and `top_k × 2` keyword candidates (bm25), fuses them with Reciprocal Rank Fusion (k = 60) and keeps `top_k`.
- **Distances stay real:** keyword-only hits get their exact cosine distance computed from the embedding stored in Chroma.
- **Match type:** each source records `match_type` (`vector`, `keyword` or `both`), and the Inspector shows it.
- **Query safety:** user text is never interpreted as FTS syntax. Every term is quoted, terms under 3 characters are dropped, and long unspaced Khmer becomes overlapping 6-character windows.
- **Fallback:** if keyword search fails, retrieval falls back to vector only. `HYBRID_SEARCH=false` restores the previous behaviour.
- **Known limits:**
  - The delete trigger scans the FTS table, which is fine at local scale.
  - A future `batch_alter_table` on `document_chunks` must recreate the triggers.

**D-23. Follow-up questions (`HISTORY_TURNS=3`, `HISTORY_MAX_CHARACTERS=4000`).**
- **What goes in the prompt:** up to 3 earlier completed question/answer pairs, as real user and assistant turns.
  - Failed, cancelled and empty answers are skipped.
  - The answer being regenerated is never included.
  - Old `[SOURCE n]` labels and fence tokens inside history are neutralized.
  - The oldest pairs are dropped first to fit the character budget.
- **Short follow-ups:** a question with fewer than 8 words or under 40 characters, such as "explain that more", is searched together with the previous question. Unspaced Khmer always counts as short.
- **Turning it off:** `HISTORY_TURNS=0` disables history.

**D-24. English / Khmer interface.**
- **How it works:** `lib/i18n.tsx` holds a typed dictionary and a `useI18n()` hook. The choice is stored in localStorage as a per-browser convenience. The server renders English and the client switches after hydration, so there is no mismatch.
- **What's translated:** navigation, dashboard, documents, upload, chat, scope, tool chips and the Settings header and Tools card.
- **Still English:** error messages, the Retrieval Inspector and the detailed settings fields. Any missing Khmer string falls back to English.
- **Review:** a native speaker should check the Khmer wording.

**D-25. Two more route-handler exceptions (binary downloads).**
Server actions cannot feed an `<img>` or a download link, so two more routes pass the backend response through untouched, after validating the input:
- `app/api/documents/[id]/pages/[page]/route.ts` serves the PDF page PNG (`pageImageUrl` in `components/documents/page-preview.tsx`).
- `app/api/backup/route.ts` serves the backup zip.
- Both still use `services/` for the backend URL, and the browser never calls FastAPI directly.
- Together with the chat stream routes (D-1), these are the only non-action paths to the backend. The Markdown export does not need one: it goes through a server action and the browser saves a Blob.

**D-26. Citation to PDF page, with the passage highlighted.**
- **Rendering:** `GET /documents/{id}/pages/{n}/image?chunk_id&zoom` renders the stored PDF with PyMuPDF on demand, in a thread. The cited chunk is located with `search_for` on text fragments and highlighted on an in-memory copy. The stored file is never modified, and nothing is cached on the server (`Cache-Control: private, max-age=300`).
- **Limits:** zoom is 1.0–3.0 and the longest side is capped at 4000 px. A missing stored file returns a generic `STORAGE_ERROR` with no path.
- **UI:** the Retrieval Inspector has a "View page" button on each chunk. The image is not lazy-loaded: end-to-end testing showed a lazy, visually hidden image never starts loading.

**D-27. First-run checklist and sample document.**
- **Checklist:** the dashboard shows five steps: Ollama running, chat model installed, embedding model installed, first PDF Ready, first chat. Each open step shows its fix (an install command to copy, or the sample button). It disappears when all five are done.
- **Sample PDF:** `POST /documents/sample` builds a small deterministic PDF (fixed bytes, so the SHA-256 duplicate check works) and sends it through the normal upload path. A second call returns 409, which the UI treats as "already there".
- **Outdated documents:** `counts.outdated` is the number of READY documents indexed with a different embedding model than the configured one. The Documents page then shows a banner with a "Reprocess all" button (`POST /documents/reprocess-all`, which skips documents that are still PROCESSING).

**D-28. Backup, export and "Chat with this document".**
- **Backup:** `GET /system/backup` returns a zip made from the SQLite online backup API (never a raw copy of the live WAL file), the stored PDFs, and a `manifest.json`. Vectors, `.env` files, ChromaDB data and `mcp_servers.json` are left out. After a restore, use "Reprocess all" to rebuild the vectors.
- **Export:** `GET /conversations/{id}/export` returns Markdown with each answer's sources (cosine distance as a raw distance) and the tools it used. The filename supports Khmer titles (RFC 5987).
- **Chat with a document:** the document page starts a conversation and stores the preselected scope in sessionStorage for that conversation (`lib/scope-preset.ts`). The chat page reads it once; without storage it opens with the default scope.

**D-29. End-to-end tests.** Playwright drives a real browser against the real Next.js and FastAPI apps. The backend uses `backend/scripts/e2e_server.py`, a dev-only server with a fake Ollama and a temporary storage folder. The journey covers: sample PDF, indexing, question, streamed answer, citation, Inspector, highlighted PDF page, Markdown export, Khmer switch, and the backup zip. Run it with `pnpm e2e`. The proposed GitHub Actions workflow is in `docs/ci/github-actions-ci.yml`, because project rules say CI files are changed by a human.

**D-30. RAG Studio: bots published as a one-line chat bubble** (scope change, 2026-12-06, requested by the user). Full design and contract: `docs/rag-studio.md`.
- **Scope:** server deployment, a chat-bubble snippet only (public page, REST samples and a React component are later), protection by a key per bot + allowed websites + rate limits.
- **Public surface:** `/public/v1/*` in the same backend process (SQLite and Chroma are single-process). `PublicHostGate` serves only `/public/*` and `/health` on `PUBLIC_HOST`, so the admin API cannot be reached through the public name even if the proxy is wrong.
- **Keys:** `pk_live_` + 43 URL-safe characters, stored as SHA-256 (a fast hash is right for 256-bit random keys), compared in constant time over all active keys, shown once. They are publishable: the allowed-website list and rate limits protect the bot. `Origin` can be forged outside a browser, so bot documents must be fine for the public to read.
- **Check order and messages:** bot exists and is published, then origin allowed (a missing Origin is refused), then key, then limits. Unknown bot, bad id and wrong key all return the same `INVALID_BOT_KEY` 401. A forged origin on an existing bot returns 403 while an unknown bot returns 401, so bot ids can be probed; they are UUIDs, so this was accepted.
- **Limits (in memory, reset on restart):** per visitor and per IP per minute, a per-bot daily cap, and a concurrency lease (`BOT_BUSY` 503 with `Retry-After` instead of queueing without bound). Applied to public chat only. The client IP comes from `X-Forwarded-For` only when `TRUST_PROXY_HEADERS` is set.
- **What visitors can see:** SSE frames are rewritten so they carry no distances, chunk ids, document ids, file paths or model name. With `show_sources` off, `[SOURCE n]` labels are also stripped from tokens and the final text. Tools are off for public bots. A bot can only search its own documents (two-bot isolation is tested).
- **Data:** migration 0004 adds `bots`, `bot_documents`, `bot_keys` and `conversations.bot_id` / `visitor_id`. On SQLite the `conversations` table has to be recreated; the migration turns foreign keys off for that step so the messages are not cascade-deleted (tested up, down and up again with data). The personal chat list excludes bot conversations. Retention: visitor chats are deleted after `BOT_CONVERSATION_RETENTION_DAYS` (30), playground chats after 7 days.
- **Widget:** `widget/` builds `backend/app/static/widget.js` (about 30 KB, 11.5 KB gzip), Shadow DOM, no `innerHTML` anywhere (tested by scanning the source and the bundle), strict `http(s)` link filter, English and Khmer.
- **Integration bugs found by the browser test:** the backend sends source labels as numbers while the widget only accepted strings (every source chip was dropped), and the backend sends roles in capitals (`USER`) while the widget expected lowercase (history was dropped). Both fixed in the widget, with tests. The widget also shows `[SOURCE 1]` as a compact `[1]`.
- **Admin routes:** `/studio` and `/studio/[id]` (Knowledge, Behavior, Appearance, Publish, Playground, Conversations). The playground uses a route handler for SSE (`app/api/bots/[id]/playground/route.ts`), the same documented exception as personal chat (D-1).

**D-31. Production release: landing page, scroll animation and sign-in** (planned 2026-12-06; spec in `docs/production.md`).
- **Accounts:** single owner, email + password, via a maintained library (no hand-written crypto or sessions). `/setup` creates the owner once, then sign-up is closed on the server.
- **Enforcement:** Next.js `proxy.ts` plus a session check in every server action and route handler, plus a shared `INTERNAL_API_TOKEN` between the frontend and the backend (mandatory in production). This replaces the Caddy `basic_auth` on the admin name from D-30.
- **Library (verified 2026-12-07):** Better Auth 1.7 (supports Next 16) with its built-in `node:sqlite` adapter, so there is
  no native module for Docker/standalone tracing. Its dialect calls `StatementSync#columns()` (Node >= 22.16); `lib/auth.ts`
  adds a small shim for older 22.x (our dev machine runs 22.14). Sign-up is closed by a server hook plus a SQLite trigger
  that allows one `user` row (race-safe). The auth forms call the library endpoints from the browser (`lib/auth-client.ts`),
  a documented exception to component -> action -> service, so the library rate limit applies.
- **Landing:** `/` becomes a marketing page; the dashboard moves to `/dashboard`; other URLs stay.
- **Animation:** 300 frames (180 desktop, 120 mobile) rendered offline from a Three.js scene by `tools/hero-frames/` in headless Chromium (about 8.1 MB and 3.7 MB as WebP), scrubbed on a canvas by scroll. No words are baked into the frames, so the overlaid text can be English or Khmer.

**D-15. Cache Components (Next.js 16)**
Route-aware client components (the sidebar uses `usePathname`) and dynamic `params` render inside `<Suspense>`. Data is fetched client-side through actions, so pages prerender a static shell.
