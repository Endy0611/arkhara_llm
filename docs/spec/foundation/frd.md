# FRD — Slice `foundation` (HOW)

Each item traces to `prd.md`. The API contract for this slice is documented in `docs/api.md`, written in Stage 04. Request and response shapes here are the authoritative behavior; `docs/api.md` must match them.

Conventions used below:
- Times are UTC ISO-8601 with offset.
- IDs are UUID4 strings unless stated otherwise.
- Every error uses the envelope from FR-6.

---

## Backend

### FR-1 `GET /health` — PR-1
- **Input:** none.
- **Output 200:** `{ "status": "ok", "app_name": "DocuChat Local", "version": "0.1.0" }`. The version comes from the package metadata.
- **Rules:** no checks of SQLite, ChromaDB or Ollama. The route is not under `/api/v1`.

### FR-2 `GET /api/v1/system/status` — PR-2, PR-5
- **Input:** none.
- **Output 200, always,** even when components are down:
  ```
  {
    "api":             { "status": "UP" },
    "sqlite":          { "status": "UP"|"DOWN", "message": str|null },
    "chroma":          { "status": "UP"|"DOWN", "message": str|null },
    "storage":         { "status": "UP"|"DOWN", "message": str|null },
    "ollama":          { "status": "UP"|"DOWN", "base_url": str, "message": str|null },
    "chat_model":      { "name": str, "availability": "AVAILABLE"|"MISSING"|"UNKNOWN", "install_command": str|null },
    "embedding_model": { "name": str, "availability": "AVAILABLE"|"MISSING"|"UNKNOWN", "install_command": str|null },
    "checked_at": datetime
  }
  ```
- **SQLite:**
  - `UP` when `SELECT 1` succeeds and the `alembic_version` revision equals the migration head.
  - `DOWN` with message "Database schema is not up to date. Run: uv run alembic upgrade head" when the table is missing or the revision differs.
  - `DOWN` with message "Database is unavailable." on a connection error.
- **ChromaDB:**
  - `UP` when the client heartbeat succeeds and the collection exists.
  - `DOWN` with message "Vector index was built with embedding model '<stored>' but '<configured>' is configured. Reset or reindex before use." when the collection's stored `embedding_model` differs from the configured one (FR-11).
  - `DOWN` with message "Vector store is unavailable." on any other error.
- **Storage:**
  - `UP` when the upload folder exists and a probe file can be written and deleted.
  - `DOWN` with message "Local storage is not writable." otherwise.
  - The path is never included.
- **Ollama:**
  - `UP` when the model list call succeeds within `OLLAMA_STATUS_TIMEOUT_SECONDS`.
  - `DOWN` with message "Ollama is not reachable. Start Ollama on the host." otherwise.
  - `base_url` is `OLLAMA_BASE_URL`, a non-secret config value that the Settings page shows as read-only.
- **Models:**
  - `UNKNOWN` when Ollama is `DOWN`.
  - `AVAILABLE` when the name matches an installed model (FR-12).
  - `MISSING` otherwise.
  - `install_command` is `"ollama pull <name>"` when `MISSING` or `UNKNOWN`, and null when `AVAILABLE`.
- **Rules:**
  - The checks run concurrently.
  - An exception in one check only marks that component `DOWN` and is logged with its error code.
  - Exception text is never copied into `message`.

### FR-3 `GET /api/v1/system/models` — PR-3
- **Output 200:**
  ```
  { "models": [ { "name": str, "size_bytes": int|null, "modified_at": datetime|null, "family": str|null, "parameter_size": str|null } ],
    "chat_model": str, "embedding_model": str }
  ```
  `models` is sorted by name. `chat_model` is the current value from `app_settings`; `embedding_model` comes from config.
- **Errors:** Ollama unreachable or timed out → 503 `OLLAMA_UNAVAILABLE`, message "The local AI runtime is unavailable."

### FR-4 `GET /api/v1/system/settings` — PR-4
- **Output 200:**
  ```
  { "chat_model": str, "temperature": float, "top_k": int, "max_context_characters": int,
    "chunk_size": int, "chunk_overlap": int, "system_prompt": str,
    "embedding_model": str, "context_window": int, "similarity_metric": "cosine",
    "max_top_k": int, "ollama_base_url": str, "updated_at": datetime }
  ```
- **State change:** if there is no `app_settings` row, the first read creates one with `id = "default"`. Its values are the defaults:
  - `OLLAMA_CHAT_MODEL`, `DEFAULT_TEMPERATURE`, `DEFAULT_TOP_K`, `MAX_CONTEXT_CHARACTERS`, `CHUNK_SIZE`, `CHUNK_OVERLAP`
  - the default system prompt from spec Part 8, which is held only in `prompt_builder.py`

  The read-only fields (`embedding_model`, `context_window`, `similarity_metric`, `max_top_k`, `ollama_base_url`) always come from config and are not stored.
- **Edge:** concurrent first reads must not create two rows. Use the fixed primary key with insert-or-ignore, then read.

### FR-5 `PUT /api/v1/system/settings` — PR-4
- **Input:** all editable fields are required. Unknown fields are rejected, including the read-only ones.
  | Field | Rule |
  |---|---|
  | `chat_model` | string, 1–200 chars, trimmed |
  | `temperature` | float, 0.0–2.0 |
  | `top_k` | int, 1 to `MAX_TOP_K` |
  | `max_context_characters` | int, 1,000–100,000 |
  | `chunk_size` | int, 200–2,000 |
  | `chunk_overlap` | int, ≥ 0 and < `chunk_size / 2` |
  | `system_prompt` | string, trimmed, 1–8,000 chars |
- **Output 200:** the same body as FR-4, with the new values.
- **Validation errors:** 422 `INVALID_CONFIGURATION`, `details: [{ "field": str, "message": str }]`. This covers both field rules and the cross-field rule.
- **Chat model check:** only when `chat_model` differs from the stored value.
  - Ollama unreachable → 503 `OLLAMA_UNAVAILABLE`, nothing saved.
  - Model not installed → 422 `MODEL_NOT_FOUND`, `details: { "model": name }`, nothing saved.
- **State change:** a single transaction updates the row and sets `updated_at`. On any error, nothing changes.
- **Note:** chunk changes apply to newly processed documents only. The UI states this in a later slice.

### FR-6 Error envelope and handlers — PR-7
- **Shape:** `{ "error": { "code": str, "message": str, "details": object|array|null } }`.
- **Codes:** all codes in spec Part 17, plus three generic ones. The additions are recorded in `docs/decisions.md`.
  | Code | When |
  |---|---|
  | `VALIDATION_ERROR` (422) | request validation fails outside settings |
  | `NOT_FOUND` (404) | the route does not exist |
  | `INTERNAL_ERROR` (500) | an unhandled exception occurs; message "An unexpected error occurred." |
- **Rules:**
  - Custom errors subclass one `AppError(code, message, status_code, details)`.
  - Handlers are registered centrally.
  - 500 responses never include exception text or a traceback. The traceback goes to the log only, with the request ID.
- **Request ID:**
  - An incoming `X-Request-ID` is accepted if it matches `^[A-Za-z0-9-]{1,64}$`; otherwise a UUID4 is generated.
  - It is returned in the `X-Request-ID` response header on every response, including errors.

### FR-7 Logging — PR-7
- **Library and format:** structlog. JSON lines when `APP_ENV=production`, console output otherwise.
- **Per request, one line:** `request_id`, `method`, `path` (no query string), `status_code`, `duration_ms`.
- **Never logged:** request or response bodies, document text, prompts, headers.
- **Domain log events** may add `operation`, `document_id`, `model_name`, `error_code`.

### FR-8 Configuration — PR-8
- **Mechanism:** pydantic-settings reads the environment and an optional `backend/.env`.
- **Variables:** every key from spec Part 15, plus:
  | Variable | Default | Rule |
  |---|---|---|
  | `OLLAMA_TIMEOUT_SECONDS` | `120` | > 0 |
  | `OLLAMA_STATUS_TIMEOUT_SECONDS` | `3` | > 0 |
  | `LOG_LEVEL` | `INFO` | |
- **Validation at startup:**
  | Rule | Constraint |
  |---|---|
  | Positive integers | sizes, limits, timeouts > 0 |
  | Chunk overlap | `0 ≤ CHUNK_OVERLAP < CHUNK_SIZE / 2` |
  | Top-K | `1 ≤ DEFAULT_TOP_K ≤ MAX_TOP_K ≤ 10` |
  | Temperature | `0 ≤ DEFAULT_TEMPERATURE ≤ 2` |
  | Database driver | `DATABASE_URL` starts with `sqlite+aiosqlite:///` |
  | CORS | `CORS_ORIGINS` is a comma-separated list of `http(s)://` origins; `*` is rejected |
  | `APP_ENV` | one of `development`, `test`, `production` |
- **Failure:** startup stops with a message naming each invalid variable.
- **Paths:** relative paths in `DATABASE_URL`, `CHROMA_PERSIST_DIR` and `UPLOAD_DIR` resolve against the `backend/` project folder, not the current working directory. Defaults land in `backend/storage/`. In Docker, the storage volume is mounted at `/app/storage`.

### FR-9 Database and schema — PR-5
- **Engine:** an async SQLAlchemy 2.x engine on aiosqlite. Each connection runs `PRAGMA foreign_keys=ON` and `PRAGMA journal_mode=WAL`.
- **Schema rules:**
  - The schema comes only from Alembic. `main.py` never calls `create_all`.
  - There is one initial revision.
  - Status columns are strings with CHECK constraints.
  - Timestamps are timezone-aware and set by the application in UTC.
- **Tables** (columns per spec Part 11):
  - `documents`
    - `checksum` is UNIQUE.
    - Indexes on `status` and `created_at`.
    - `status` is one of `PROCESSING`, `READY`, `FAILED`.
  - `document_chunks`
    - `id` is the stable chunk ID string.
    - FK `document_id` → `documents.id`, ON DELETE CASCADE.
    - UNIQUE `(document_id, chunk_index)`; index on `document_id`.
  - `conversations`: index on `updated_at`.
  - `messages`
    - FK `conversation_id` → `conversations.id`, ON DELETE CASCADE.
    - Index on `(conversation_id, created_at)`.
    - `role` is `USER` or `ASSISTANT`; `status` is `COMPLETE`, `GENERATING`, `FAILED` or `CANCELLED`.
    - `model_name` and `temperature` are nullable.
  - `message_sources`
    - FK `message_id` → `messages.id`, ON DELETE CASCADE.
    - FK `document_id` → `documents.id`, ON DELETE CASCADE.
    - `chunk_id` is a plain string with no FK, so the snapshot survives a reprocess.
    - Indexes on `message_id` and `document_id`.
  - `app_settings`: `id` is a string; one row, `"default"`.
- **Repositories:** one per aggregate, no business logic.
  - This slice uses `app_settings_repository`, plus the bulk status updates for FR-13 in the document and message repositories.
  - Other repository methods arrive with their slices.

### FR-10 Local storage — PR-5
- At startup, the app creates `UPLOAD_DIR`, `CHROMA_PERSIST_DIR` and the SQLite file's parent folder if they are missing.
- A creation failure is logged as `STORAGE_ERROR`, but startup continues and the status reports `DOWN`.
- `security/path_guard.py` provides `resolve_inside(base, name)`. It rejects absolute names, `..` segments, drive letters and anything that resolves outside `base`. It is used by the storage probe now and by uploads later.

### FR-11 ChromaDB — PR-5
- **Client:** only `vector_store_service.py` imports `chromadb`. It uses a `PersistentClient` on `CHROMA_PERSIST_DIR` with `anonymized_telemetry=False`.
- **Collection:** `docuchat_chunks`, created with metadata `{ "hnsw:space": "cosine", "embedding_model": <configured> }`. If the collection already exists, its stored `embedding_model` is compared with the config and FR-2 reports a mismatch. The collection is never modified automatically.
- **This slice implements `health_check()`**, which returns status plus an optional mismatch message. The other interface methods (`add_chunks`, `search_chunks`, `delete_document_chunks`, `get_document_chunks`) belong to `document-ingestion`.
- **Threading:** blocking Chroma calls run in a worker thread so they never block the event loop.

### FR-12 Ollama adapter — PR-2, PR-3
- **Client:** only `ollama_service.py` imports `ollama`. It uses `AsyncClient(host=OLLAMA_BASE_URL, timeout=…)`.
- **Methods in this slice:** `list_models()` and `is_model_installed(name, installed)`.
- **Name matching:** a configured name without a tag also matches `<name>:latest`. A configured name with a tag must match exactly. Comparison is case-sensitive.
- **Errors:** connection errors, timeouts and HTTP errors become `OllamaUnavailableError` (`OLLAMA_UNAVAILABLE`, 503).
- **Never pulls models.** No method in the adapter can download a model.

### FR-13 Restart recovery — PR-6
- **When:** at startup, after the schema check passes. If the schema is not migrated, recovery is skipped and a warning is logged.
- **Documents:** `status = PROCESSING` becomes `FAILED`, with `error_message` "Processing was interrupted by an application restart. Reprocess this document." and `updated_at` set.
- **Messages:** `status = GENERATING` becomes `FAILED`. `content` is unchanged and `updated_at` is set.
- **Logging:** a single transaction, with the number of documents and messages changed (counts only).

### FR-14 CORS and limits — PR-7, PR-8
- **Origins:** exactly `CORS_ORIGINS`.
- **Methods:** GET, POST, PUT, PATCH, DELETE.
- **Headers:** `Content-Type`, `X-Request-ID`. No credentials.
- **Docs:** OpenAPI docs at `/docs` in development and test only; disabled when `APP_ENV=production`.

---

## Frontend

### FR-15 Base API client `lib/api.ts` — PR-11
- **Server-only:** marked with `import "server-only"` and reads `API_BASE_URL`. A missing value raises a configuration error at first use.
- **`apiFetch<T>(path, init)`:**
  - JSON in and out, with a timeout of `AbortSignal.timeout(10000)`.
  - On a non-2xx response, parses the envelope into `ApiError { code, message, details, status }`.
  - On a network failure or timeout, returns `ApiError` with code `BACKEND_UNAVAILABLE`.
  - On an unparseable error body, returns `INTERNAL_ERROR`.

### FR-16 `services/system.service.ts` — PR-11
- One function per endpoint: `getHealth`, `getSystemStatus`, `getModels`, `getSettings`, `updateSettings(body)`.
- Typed with interfaces in `types/system.ts`. These functions call `apiFetch` only.

### FR-17 `actions/system.action.ts` — PR-11
- **Directive:** `"use server"`.
- **Actions:** `getSystemStatusAction`, `getModelsAction`, `getSettingsAction`, `updateSettingsAction(input)`.
- **Return type:** each returns `ActionResult<T> = { success: true, data: T, error: null } | { success: false, data: null, error: { code, message, details } }`.
- **Validation:** `updateSettingsAction` checks the input with Zod using the same ranges as FR-5 before calling the service.
- **Error messages:** codes map to readable messages in `lib/error-messages.ts`, with a generic fallback for unknown codes. Actions never throw to the caller.

### FR-18 App shell — PR-9
- **Layout:** the root layout holds the providers (TanStack Query, theme, toaster from `lib/toast.ts`) and the shadcn `SidebarProvider`.
- **Sidebar content:** the logo with "DocuChat Local", a "Dashboard" link to `/` (active state), a theme toggle (dark/light, remembered), and the Ollama status indicator in the footer.
- **Ollama indicator:** a TanStack Query with `queryFn: getSystemStatusAction`, `refetchInterval: 30000`, `refetchOnWindowFocus: true`. Each state has an icon and text:
  | State | Shown as | Condition |
  |---|---|---|
  | loading | skeleton | first load |
  | ready | "Ollama ready" | Ollama `UP` and both models `AVAILABLE` |
  | model missing | "Model missing" | Ollama `UP` and either model `MISSING` |
  | offline | "Ollama offline" | Ollama `DOWN` |
  | backend unreachable | "Backend unreachable" | action failed |
- **Mobile:** below the md breakpoint the sidebar is an off-canvas sheet with a trigger button.

### FR-19 Home page `/` — PR-10
- **Page:** a Server Component shell with a client `SystemStatusPanel`. Heading "Welcome to DocuChat Local", tagline "Your Documents. Your Knowledge. Your Local AI.", one-sentence description.
- **Panel, built from FR-2 data:**
  - A row per component (API, SQLite, ChromaDB, Storage, Ollama, chat model, embedding model), each with a status badge (icon + text) and its message.
  - When any `install_command` is present, an "Install required models" block lists each command with a Copy button. Copy writes to the clipboard and shows a toast.
  - When Ollama is `DOWN`, a hint says "Start Ollama on the host, then click Retry."
- **States:**
  - loading: skeleton rows.
  - error (action failed): message plus a Retry button that refetches.
  - success: the rows.
- **Data:** shares the FR-18 query key, so there is no duplicate fetching.

### FR-20 Theme and visual base — PR-9
- **Library:** `next-themes`, the shadcn-documented mechanism. `defaultTheme="dark"`, attribute `class`.
- **Palette:** slate surfaces with one emerald accent, defined through shadcn CSS variables.
- **Rules:** Lucide icons only, no emoji, visible `focus-visible` rings, contrast ≥ 4.5:1 for body text in both themes.

---

## Runtime and docs

### FR-21 Docker — PR-12
- **Backend image:** `backend/Dockerfile`, `python:3.12-slim` with uv, `uv sync --frozen --no-dev`. The command runs `alembic upgrade head`, then `uvicorn app.main:app --host 0.0.0.0 --port 8000`. It runs as a non-root user.
- **Frontend image:** `frontend/Dockerfile`, a multi-stage build on `node:22-alpine` with pnpm and Next.js `output: "standalone"`, running as a non-root user.
- **`docker-compose.yml` services:**
  - `backend`
    - Env: `OLLAMA_BASE_URL=http://host.docker.internal:11434`, `CORS_ORIGINS=http://localhost:3000`.
    - `extra_hosts: ["host.docker.internal:host-gateway"]`.
    - Volume `docuchat-storage:/app/storage`.
    - Healthcheck on `/health` using Python, not curl.
    - Port `8000:8000`, published for Swagger in development.
  - `frontend`
    - Env `API_BASE_URL=http://backend:8000/api/v1`.
    - `depends_on` the backend being healthy.
    - Port `3000:3000`.

### FR-22 Env examples and ignore rules — PR-8, PR-12
- `.env.example` files:
  - Root `.env.example`: Compose overrides.
  - `backend/.env.example`: spec Part 15 plus the FR-8 additions.
  - `frontend/.env.example`: `API_BASE_URL`.
- `.gitignore` covers `.env`, `.env.*` (but not `!.env.example`), `storage/`, `node_modules/`, `.next/`, `.venv/`, `__pycache__/`, `.pytest_cache/`, `.ruff_cache/`, coverage output, `CLAUDE.local.md` and `.claude/settings.local.json`.

### FR-23 Docs — PR-13
- **`docs/ARCHITECTURE.md`:**
  - Mermaid diagram: browser → Next.js (component → action → service, plus the SSE route handler exception) → FastAPI layers → Ollama / ChromaDB / SQLite / file storage.
  - Backend folder rules.
  - The two-actor model.
- **`docs/implementation-plan.md`:** the 7-slice checklist, with this slice's items ticked only once they are verified.
- **`docs/decisions.md`:** the two Part 0.3 exceptions, the extra error codes (FR-6), the storage path base (FR-8), `chunk_id` without an FK (FR-9), recovery of `GENERATING` messages (FR-13), `next-themes` (FR-20), and the inapplicable Spring rules.
- **`docs/testing.md`:** test commands, test layout, and the manual check for this slice.
- **`docs/api.md`:** the FR-1 to FR-5 endpoints and the error codes.

## Edge cases summary
| Case | Expected |
|---|---|
| Ollama stopped | status 200 with ollama DOWN and models UNKNOWN plus install commands; models 503; settings PUT with a changed model returns 503 and saves nothing |
| Ollama up, `embeddinggemma:latest` installed, config `embeddinggemma` | AVAILABLE |
| Config `qwen3:8b`, only `qwen3:4b` installed | MISSING, `ollama pull qwen3:8b` |
| DB file missing or not migrated | sqlite DOWN with the migrate message; the API still starts; recovery skipped |
| Chroma collection built with another embedding model | chroma DOWN with the mismatch message; the collection is untouched |
| `X-Request-ID: ../../etc` | rejected; a new UUID4 is generated and returned |
| PUT settings with `chunk_overlap = chunk_size / 2` | 422 `INVALID_CONFIGURATION` on field `chunk_overlap` |
| PUT settings with `embedding_model` | 422 `INVALID_CONFIGURATION`, unknown field |
| Unhandled exception in a route | 500 `INTERNAL_ERROR`, generic message, no trace in the body |
| Backend down while the UI is open | sidebar shows "Backend unreachable"; the home page shows the error state with Retry |
