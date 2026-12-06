# Testing

## Commands

```bash
cd backend
uv run pytest -q            # 434 tests (unit + integration)
uv run ruff check . && uv run ruff format --check .

cd frontend
pnpm test                   # Vitest, 239 tests
pnpm --dir ../widget test   # Vitest, 172 tests (the embeddable widget)
pnpm e2e                    # Playwright, 3 journeys (incl. Studio -> published bot -> widget on another website) (needs uv and `pnpm exec playwright install chromium` once)
pnpm lint
pnpm typecheck              # next typegen + tsc --noEmit
pnpm build
```

Layering check (must print nothing):

```bash
grep -r "services/" frontend/components frontend/hooks
```

## Backend (`backend/tests/`)

- **Isolation.** Every test uses `tmp_path` for SQLite, ChromaDB and uploads, with `APP_ENV=test` and the real Alembic migrations. Ollama is always replaced by `FakeOllama` (`tests/conftest.py`), which uses deterministic bag-of-words embeddings and scripted tokens. No test needs a running Ollama, and none touch developer data.
- **Unit tests** (`tests/unit/`) cover:
  - settings validation and path resolution
  - path guard and file validator
  - PDF extraction, including empty, scanned, malformed and encrypted PDFs (built with PyMuPDF in the test)
  - chunking (merge, split, overlap, page boundaries, stable ids)
  - the Ollama adapter (error mapping, timeout, no `pull`)
  - the ChromaDB adapter (cosine metric, model mismatch, telemetry off)
  - context builder, prompt builder, citation validator, titles and SSE frames
- **Integration tests** (`tests/integration/`) cover:
  - health, request ids, error envelope, CORS and the request log
  - system status for every component state, models, and settings (bounds, all-or-nothing saves)
  - migrations matching the models, SQLite foreign keys, and restart recovery
  - upload, processing, chunks, vectors and preview; duplicate and invalid files; Ollama down during processing; reprocess; list, search and counts; delete clean-up
  - tools and MCP (`test_tools_api.py`, `unit/test_tool_service.py`): calculator safety, SSRF guard, RSS/HTML parsing, internet switch, bounded tool loop, a real stdio MCP server round trip
  - hybrid search (`test_hybrid_search.py`): exact-term and Khmer keyword hits, `match_type`, FTS sync on delete/reprocess, hybrid off
  - follow-ups (`test_chat_history.py`): history turns, budget trimming, regenerate exclusion, combined retrieval query
  - hardening (`test_hardening.py`): origin guard, Host check, body cap, page limit, a failed vector delete keeps the records, spoofed source headers
  - conversation CRUD, the full RAG stream, citations, no-results without a model call, scope validation, generation errors, Ollama offline, cancel, regenerate, the Retrieval Inspector, and cascading deletes

The spec-to-test mapping is in `docs/spec/foundation/spec.md`.

## Frontend (`frontend/**/*.test.ts(x)`)

| File | Covers |
|---|---|
| `lib/api.test.ts` | Base fetch, error envelope, timeout, network failure, missing `API_BASE_URL` |
| `lib/sse.test.ts` | SSE parsing: split chunks, CRLF line endings, malformed frames |
| `actions/system.action.test.ts` | Result shape, error mapping, settings validation |
| `hooks/use-chat-stream.test.ts` | Streaming, error events, JSON errors, interrupted streams, malformed frames, cancellation, Stop, Regenerate |
| `components/layout/*.test.tsx` | Ollama status indicator states; sidebar links only to existing routes |
| `components/dashboard/system-status-panel.test.tsx` | Loading, healthy, missing model (copy command), Ollama down, error with Retry |
| `components/retrieval/retrieval-inspector.test.tsx` | Query info, raw distance (no percentages), expand/collapse, empty and error states |
| `components/chat/chat-components.test.tsx` | Citation links, no raw HTML, message actions, cancelled and failed notes |
| `components/documents/upload-and-settings.test.tsx` | Dropzone rejection messages, settings and question validation |

## Manual end-to-end test (needs Ollama and the models)

1. `ollama serve`, then `ollama pull qwen3:8b` and `ollama pull embeddinggemma`.
2. Start the backend and frontend (see README). The sidebar shows "Ollama ready".
3. Upload a text-based PDF. Its status goes from Processing to Ready, and the detail page shows pages, chunks and the extracted text.
4. Start a new chat and ask a question about the PDF. The answer streams with `[SOURCE n]` citations.
5. Click a citation. The Retrieval Inspector shows the rank, file, page, raw cosine distance and chunk text.
6. Press Stop during an answer: the partial text is kept and marked as stopped. Then Regenerate it.
7. Restart both servers. Documents and history are still there.
8. Delete the document. Its chunks, vectors and file are gone, and old answers lose their source links.

## Results recorded on 2026-11-29 (Windows 11, Python 3.12.7, Node 22.14)

| Check | Result |
|---|---|
| Backend `pytest` | 434 passed (adds bots, keys, origins, public gateway, rate limits, retention, migration 0004) |
| Backend `ruff check` and `ruff format --check` | Clean |
| Frontend `vitest` | 239 passed |
| Widget `vitest` | 172 passed; bundle 30.9 KB (11.5 KB gzip, limit 40 KB gzip); no unsafe DOM/eval APIs in source or bundle |
| End-to-end `pnpm e2e` (Chromium, fake Ollama) | 2 passed: sample PDF → indexed → question → citation → highlighted PDF page → Markdown export → Khmer switch; backup zip |
| `pnpm lint` and `tsc` | Clean |
| `pnpm build` | Succeeded |

A live smoke test ran with Ollama stopped (backend on a temporary database, plus `next start`):

- `/health` and `/system/status` reported Ollama `DOWN` and both models `UNKNOWN`.
- The upload was accepted, then became `FAILED` with "The local AI runtime is unavailable."
- Asking a question returned 422 `NO_READY_DOCUMENTS` through the Next route handler.
- All pages returned 200, and an unknown route returned 404.

### Live run with real models (2026-11-29, `qwen2.5-coder:7b` + `embeddinggemma`, RTX 4060)

Run it yourself with the backend on port 8010:
```bash
uv run python scripts/smoke_live.py --base http://127.0.0.1:8010 --internet
```
It uses a throwaway database.

| Check | Result |
|---|---|
| Status, models, tool capability | Ollama UP; both models AVAILABLE; `model_supports_tools = true` |
| Upload and indexing | READY in about 2 s |
| RAG answer | Correct (`XQ-7731`, cites `[SOURCE 1]`); hybrid `match_type = both`; about 1–8 s |
| Follow-up "Who approves them?" | Correct, cites `[SOURCE 1]` |
| "What is 15% of 2400?" | Calculator tool called, `= 360` |
| News tool (called directly) | 3 live Google News headlines. The web page tool refused `127.0.0.1` (SSRF guard). |
| News question in chat | The model did not choose the news tool and answered from the documents. This is a model limitation; `qwen3:8b` is better at choosing tools. |

The live run found three problems, fixed the same day:
1. `qwen2.5-coder` writes tool calls as JSON text, so they are now parsed (`parse_text_tool_calls`, `find_embedded_tool_calls`).
2. History answers rewrote `[SOURCE n]` as "(source n)", and the model copied that style. History labels are now removed instead.
3. The tool instructions were strengthened.

Not yet run on this machine:

- the manual test above with real models (Ollama was not running);
- `docker compose up` (Docker commands need interactive approval);
- a visual check in a browser.
