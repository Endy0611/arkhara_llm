# Spec — Slice `foundation` (testable examples)

This file makes `frd.md` testable without repeating it.
- Shapes and rules: `frd.md`.
- API contract file: `docs/api.md`, created in Stage 04. There is no `contracts/` folder in this repo (decision of 2026-11-29). This file never copies the schema.

Test roots: `backend/tests/` (pytest) and `frontend/**/*.test.ts(x)` (Vitest).

## 1. Concrete examples

### E1 Health (FR-1)
`GET /health` → `200 {"status":"ok","app_name":"DocuChat Local","version":"0.1.0"}`, header `X-Request-ID: <uuid4>`.

### E2 Model name matching (FR-12)
| Configured | Installed | Result |
|---|---|---|
| `embeddinggemma` | `embeddinggemma:latest` | AVAILABLE |
| `embeddinggemma` | `embeddinggemma` | AVAILABLE |
| `embeddinggemma:latest` | `embeddinggemma:latest` | AVAILABLE |
| `qwen3:8b` | `qwen3:8b` | AVAILABLE |
| `qwen3:8b` | `qwen3:4b`, `qwen3:latest` | MISSING |
| `qwen3` | `qwen3:8b` | MISSING (only `:latest` is implied) |
| `Qwen3:8b` | `qwen3:8b` | MISSING (case-sensitive) |

### E3 Status with Ollama stopped (FR-2)
Setup: migrated DB, fresh Chroma folder, writable storage, Ollama raises a connection error.
Response 200; relevant fields:
```
ollama.status = "DOWN"; ollama.message = "Ollama is not reachable. Start Ollama on the host."
chat_model      = {"name":"qwen3:8b","availability":"UNKNOWN","install_command":"ollama pull qwen3:8b"}
embedding_model = {"name":"embeddinggemma","availability":"UNKNOWN","install_command":"ollama pull embeddinggemma"}
sqlite.status = chroma.status = storage.status = api.status = "UP"
```
The response text contains no part of the temp storage path.

### E4 Status with a missing model (FR-2)
Ollama installed: `["qwen3:8b", "llama3.2:latest"]` → `chat_model.availability="AVAILABLE"`, `install_command=null`; `embedding_model.availability="MISSING"`, `install_command="ollama pull embeddinggemma"`.

### E5 Status with an unmigrated DB (FR-2, FR-13)
An empty SQLite file, no `alembic upgrade`. App startup succeeds (recovery skipped). `sqlite = {"status":"DOWN","message":"Database schema is not up to date. Run: uv run alembic upgrade head"}`.

### E6 Embedding-model mismatch (FR-11)
The collection `docuchat_chunks` was created with `embedding_model="nomic-embed-text"`; the configured model is `embeddinggemma`.
- `chroma.status="DOWN"`.
- `chroma.message="Vector index was built with embedding model 'nomic-embed-text' but 'embeddinggemma' is configured. Reset or reindex before use."`
- The collection metadata is unchanged afterwards.

### E7 Settings first read (FR-4)
Defaults from config. `GET /api/v1/system/settings` on an empty table →
```
chat_model="qwen3:8b", temperature=0.2, top_k=3, max_context_characters=18000,
chunk_size=800, chunk_overlap=120, system_prompt starts with "You are DocuChat Local, a private document assistant.",
embedding_model="embeddinggemma", context_window=8192, similarity_metric="cosine", max_top_k=10,
ollama_base_url=<OLLAMA_BASE_URL>, updated_at=<UTC, offset +00:00>
```
Two consecutive GETs leave exactly one row, with `id="default"`.

### E8 Settings update (FR-5)
Body: `{chat_model:"qwen3:8b", temperature:0.7, top_k:5, max_context_characters:12000, chunk_size:600, chunk_overlap:100, system_prompt:"Be brief."}`, chat model unchanged → 200 with these values. Ollama is not called.

Boundary table; every invalid row → 422 `INVALID_CONFIGURATION` with `details[0].field` equal to the field name:
| Field | Valid edge | Invalid |
|---|---|---|
| temperature | 0.0, 2.0 | -0.1, 2.1 |
| top_k | 1, 10 | 0, 11 |
| max_context_characters | 1000, 100000 | 999, 100001 |
| chunk_size | 200, 2000 | 199, 2001 |
| chunk_overlap (chunk_size=800) | 0, 399 | -1, 400 |
| system_prompt | "x", 8000 chars | "", "   ", 8001 chars |
| chat_model | "a" | "", 201 chars |
| (extra) `embedding_model:"x"` | — | field `embedding_model` |

Changing the model to `"llama3.2"` when it is not installed → 422 `{"error":{"code":"MODEL_NOT_FOUND",…,"details":{"model":"llama3.2"}}}`. The row is unchanged.
Changing the model when Ollama is down → 503 `OLLAMA_UNAVAILABLE`. The row is unchanged.

### E9 Errors (FR-6)
| Request | Response |
|---|---|
| `GET /api/v1/nope` | 404 `{"error":{"code":"NOT_FOUND","message":"Resource not found.","details":null}}` |
| A route that raises `RuntimeError("secret /path")` | 500 `{"error":{"code":"INTERNAL_ERROR","message":"An unexpected error occurred.","details":null}}`. The body contains neither "secret" nor "/path". The log has `error_code=INTERNAL_ERROR` and `request_id`. |
| `X-Request-ID: abc-123` | echoed as `abc-123` |
| `X-Request-ID: ../../etc` | a new UUID4 is returned |

### E10 Request log (FR-7)
One request to `/health` produces exactly one access log event. Its keys, excluding structlog's own `event`, `level` and `timestamp`, are exactly `{request_id, method, path, status_code, duration_ms}`. `path` has no query string.

### E11 Config validation (FR-8)
| Env | Result |
|---|---|
| `CORS_ORIGINS=*` | `ValidationError` mentioning `CORS_ORIGINS` |
| `CHUNK_SIZE=800, CHUNK_OVERLAP=400` | error mentioning `CHUNK_OVERLAP` |
| `DEFAULT_TOP_K=11` | error mentioning `DEFAULT_TOP_K` |
| `MAX_TOP_K=11` | error mentioning `MAX_TOP_K` |
| `DATABASE_URL=postgresql://x` | error mentioning `DATABASE_URL` |
| `APP_ENV=staging` | error mentioning `APP_ENV` |
| `UPLOAD_DIR=./storage/uploads` | resolves to `<backend>/storage/uploads`, whatever the cwd |

### E12 Path guard (FR-10)
With `base=/tmp/x`:
- `resolve_inside(base, "a.pdf")` returns `/tmp/x/a.pdf`.
- These raise `PathTraversalError`: `"../a.pdf"`, `"/etc/passwd"`, `"C:\\Windows\\win.ini"`, `"C:a.pdf"`, `"sub/../../a.pdf"`, `"..\\a.pdf"`, `""`.

### E13 Restart recovery (FR-13)
Before:
- doc A `PROCESSING`, doc B `READY`, doc C `FAILED("x")`
- message M1 `GENERATING` (content "partial"), message M2 `COMPLETE`

After startup:
- doc A `FAILED`, `error_message="Processing was interrupted by an application restart. Reprocess this document."`, `updated_at` > before
- doc B and doc C unchanged
- M1 `FAILED`, content still "partial"; M2 unchanged

### E14 Frontend states (FR-17 to FR-19)
| `getSystemStatusAction` result | Sidebar indicator text | Home panel |
|---|---|---|
| pending | skeleton (`data-testid="ollama-status-skeleton"`) | skeleton rows |
| success, Ollama UP, both AVAILABLE | "Ollama ready" | 7 rows, no install block |
| success, Ollama UP, embedding MISSING | "Model missing" | install block with `ollama pull embeddinggemma` and a Copy button |
| success, Ollama DOWN | "Ollama offline" | hint "Start Ollama on the host, then click Retry." and an install block for both |
| `{success:false, error.code:"BACKEND_UNAVAILABLE"}` | "Backend unreachable" | error message and a Retry button. Clicking Retry calls the action again. |

Action error mapping example: `ApiError{code:"OLLAMA_UNAVAILABLE"}` → `{success:false, data:null, error:{code:"OLLAMA_UNAVAILABLE", message:"The local AI runtime (Ollama) is not reachable. Start Ollama and try again.", details:null}}`.

---

## 2. Test list (traceability)
B = `backend/tests/`, F = `frontend/`.

| Test | FR | RL |
|---|---|---|
| B `integration/test_health.py::test_health_ok` | FR-1 | — |
| B `integration/test_health.py::test_request_id_echoes_safe_value` | FR-6 | RL-6 |
| B `integration/test_health.py::test_request_id_rejects_unsafe_value` | FR-6 | RL-6 |
| B `integration/test_health.py::test_unknown_route_returns_not_found_envelope` | FR-6 | RL-4 |
| B `integration/test_health.py::test_unhandled_error_returns_generic_500` | FR-6 | RL-4 |
| B `integration/test_health.py::test_unhandled_error_logged_with_request_id` | FR-6, FR-7 | RL-39 |
| B `integration/test_health.py::test_request_log_fields_only` | FR-7 | RL-38 |
| B `integration/test_health.py::test_docs_disabled_in_production` | FR-14 | RL-12 |
| B `integration/test_health.py::test_cors_allows_configured_origin_only` | FR-14 | RL-5 |
| B `integration/test_system_status.py::test_status_all_up` | FR-2 | — |
| B `integration/test_system_status.py::test_status_ollama_down_models_unknown` | FR-2 | RL-16 |
| B `integration/test_system_status.py::test_status_model_missing_has_install_command` | FR-2 | — |
| B `integration/test_system_status.py::test_status_latest_tag_counts_as_available` | FR-2, FR-12 | RL-15 |
| B `integration/test_system_status.py::test_status_unmigrated_db_reports_down` | FR-2, FR-9 | RL-25 |
| B `integration/test_system_status.py::test_status_chroma_model_mismatch` | FR-2, FR-11 | — |
| B `integration/test_system_status.py::test_status_storage_not_writable` | FR-2, FR-10 | — |
| B `integration/test_system_status.py::test_status_hides_paths` | FR-2 | RL-4 |
| B `integration/test_system_models.py::test_models_sorted_with_configured_names` | FR-3 | — |
| B `integration/test_system_models.py::test_models_ollama_down_returns_503` | FR-3 | — |
| B `integration/test_settings_api.py::test_get_settings_creates_default_row_once` | FR-4 | — |
| B `integration/test_settings_api.py::test_get_settings_read_only_fields_from_config` | FR-4 | RL-29 |
| B `integration/test_settings_api.py::test_put_settings_valid_updates` | FR-5 | — |
| B `integration/test_settings_api.py::test_settings_updated_at_is_utc` | FR-5 | RL-18 |
| B `integration/test_settings_api.py::test_settings_bounds_valid_edges` (parametrized) | FR-5 | RL-14 |
| B `integration/test_settings_api.py::test_settings_bounds_invalid` (parametrized) | FR-5 | RL-14 |
| B `integration/test_settings_api.py::test_put_settings_rejects_unknown_field` | FR-5 | RL-3 |
| B `integration/test_settings_api.py::test_put_settings_model_missing_saves_nothing` | FR-5 | RL-17 |
| B `integration/test_settings_api.py::test_put_settings_ollama_down_saves_nothing` | FR-5 | RL-17 |
| B `integration/test_settings_api.py::test_put_settings_unchanged_model_skips_ollama` | FR-5 | — |
| B `integration/test_database.py::test_migrations_match_models` | FR-9 | RL-26 |
| B `integration/test_database.py::test_sqlite_foreign_keys_enabled` | FR-9 | RL-27 |
| B `integration/test_database.py::test_recovery_marks_interrupted_documents_failed` | FR-13 | RL-19 |
| B `integration/test_database.py::test_recovery_marks_generating_messages_failed_keeps_content` | FR-13 | RL-19 |
| B `integration/test_database.py::test_recovery_skipped_when_not_migrated` | FR-13 | — |
| B `integration/test_storage.py::test_startup_creates_storage_dirs` | FR-10 | RL-40 |
| B `unit/test_settings.py::test_defaults_load` | FR-8 | — |
| B `unit/test_settings.py::test_settings_rejects_invalid` (parametrized, E11) | FR-8 | RL-5 |
| B `unit/test_settings.py::test_relative_paths_resolve_against_backend_dir` | FR-8 | — |
| B `unit/test_path_guard.py::test_path_guard_accepts_plain_name` | FR-10 | RL-7 |
| B `unit/test_path_guard.py::test_path_guard_rejects` (parametrized, E12) | FR-10 | RL-7 |
| B `unit/test_ollama_service.py::test_model_match` (parametrized, E2) | FR-12 | RL-15 |
| B `unit/test_ollama_service.py::test_list_models_maps_response` | FR-12 | — |
| B `unit/test_ollama_service.py::test_connection_error_maps_to_unavailable` | FR-12 | — |
| B `unit/test_ollama_service.py::test_status_ollama_timeout_marks_down` | FR-12 | RL-9 |
| B `unit/test_ollama_service.py::test_adapter_has_no_pull` | FR-12 | RL-11 |
| B `unit/test_vector_store_service.py::test_health_creates_cosine_collection` | FR-11 | — |
| B `unit/test_vector_store_service.py::test_health_reports_model_mismatch_without_changes` | FR-11 | — |
| B `unit/test_vector_store_service.py::test_chroma_telemetry_disabled` | FR-11 | RL-37 |
| F `lib/api.test.ts` › returns parsed JSON / parses error envelope / network failure → BACKEND_UNAVAILABLE / times out / unparseable body → INTERNAL_ERROR / missing API_BASE_URL throws | FR-15 | RL-9, RL-10 |
| F `actions/system.action.test.ts` › success result / returns error result on ApiError / on network failure / rejects out-of-range without calling service / unknown code gets fallback message | FR-16, FR-17 | RL-14, RL-32 |
| F `components/layout/ollama-status.test.tsx` › one case per E14 row | FR-18 | RL-34, RL-35 |
| F `components/layout/app-sidebar.test.tsx` › links only to existing routes | FR-18 | RL-36 |
| F `components/dashboard/system-status-panel.test.tsx` › one case per E14 row / renders text label per state / Copy writes the command to the clipboard / Retry refetches | FR-19 | RL-34, RL-35 |

Checks that are not automated tests (reported in Stage 04/05):
| Check | FR | RL |
|---|---|---|
| `uv run alembic upgrade head` on an empty DB | FR-9 | RL-25 |
| `pnpm build` succeeds; `pnpm lint` and `uv run ruff check .` are clean | FR-15–FR-20 | RL-44 |
| `docker compose config` validates; `docker compose up --build` reaches healthy (needs your approval for `docker`) | FR-21 | RL-13 |
| `grep` checks from `rules.md` | — | RL-1, 8, 10, 11, 20–24, 29, 31, 33, 37 |
| Docs exist and match: `ARCHITECTURE.md`, `implementation-plan.md`, `decisions.md`, `testing.md`, `api.md` | FR-23 | RL-45 |
| Theme default dark, toggle persists; manual check in `pnpm dev` | FR-20 | — |
