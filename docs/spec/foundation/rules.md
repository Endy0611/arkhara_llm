# Rules — Slice `foundation`

These rules add to `CLAUDE.md` and `.claude/rules/{security,scope,git-workflow,mcp-usage}.md` and never contradict them. Spec Part 0 wins over everything else (decision of 2026-11-29).

Every rule names a check, so a reviewer can answer pass or fail.
- `grep` checks run from the repo root and must return the stated result.
- `test:` names the test that proves the rule (the list is in `spec.md`).

## Applicability of `.claude/rules`
| File | Status | Mapping used here |
|---|---|---|
| `security.md` | Applies, except "Access" | No auth (spec 0.1): there is no Keycloak/JWT, role or ownership check. Bean Validation → Pydantic. Everything else applies. |
| `scope.md`, `git-workflow.md`, `mcp-usage.md` | Apply in full | — |
| `api-design.md` | N/A (`*.java` only) | Spec Part 17 envelope instead of RFC 7807; 422 for validation (FRD FR-5/FR-6). Intent kept: DTOs only, no stack traces, paginated lists (later slices). |
| `clean-architecture.md` | N/A (`*.java`) | Spec 0.2 layering instead (RL-20..RL-24). |
| `flyway.md`, `jpa-postgres.md` | N/A | Alembic owns the schema (RL-25..RL-28). Intent kept: never edit an applied migration, index FKs, UTC timestamps. |
| `testing.md` | N/A (`src/test` only) | RL-40..RL-45 give the pytest/Vitest equivalents. |
| `spring-security.md`, `resilience-feign.md`, `messaging-rabbitmq.md`, `payment-safety.md` | N/A | No auth, no inter-service calls, no broker, no payments. Timeout intent kept in RL-9. |

---

## Security
| ID | Rule | Check |
|---|---|---|
| RL-1 | No `.env` file is created, read or committed. Only `.env.example` files exist in the repo. | `git ls-files \| grep -E '(^\|/)\.env($\|\.)' \| grep -v '\.env\.example$'` → empty |
| RL-2 | No credentials or tokens appear in code, tests, docs or examples. This app needs none. | `secret-scan` hook clean; review `.env.example` files |
| RL-3 | Every request body is a Pydantic model with `extra="forbid"` and explicit bounds. No `dict`/`Any` bodies. | `grep -rn "Body(\|: dict" backend/app/controller` → empty; test: `test_put_settings_rejects_unknown_field` |
| RL-4 | Responses never include stack traces, exception text, SQL, class names or filesystem paths. | test: `test_unhandled_error_returns_generic_500`, `test_status_hides_paths`; `grep -rn "str(e)\|repr(e)\|traceback" backend/app/controller backend/app/exception` → only the log call in the 500 handler |
| RL-5 | CORS allows only the `CORS_ORIGINS` origins; `*` is rejected at startup; no credentials. | test: `test_settings_rejects_wildcard_cors`, `test_cors_allows_configured_origin_only` |
| RL-6 | `X-Request-ID` from the client is used only if it matches `^[A-Za-z0-9-]{1,64}$`. | test: `test_request_id_rejects_unsafe_value` |
| RL-7 | File access under storage goes through `security/path_guard.resolve_inside()`. No user input is joined into paths elsewhere. | `grep -rn "os.path.join\|/ \"" backend/app --include=*.py` outside `path_guard.py` and `config/` → reviewed, no input-derived parts; test: `test_path_guard_*` |
| RL-8 | No `eval`, `exec`, `subprocess`, `os.system` or `shell=True` anywhere in `backend/app`. | `grep -rnE "\beval\(\|\bexec\(\|subprocess\|os\.system\|shell=True" backend/app` → empty |
| RL-9 | Every outbound call has a timeout: Ollama via `OLLAMA_TIMEOUT_SECONDS` / `OLLAMA_STATUS_TIMEOUT_SECONDS`, the frontend `apiFetch` via a 10 s `AbortSignal.timeout`. | test: `test_status_ollama_timeout_marks_down`, `api.test.ts > times out` |
| RL-10 | `API_BASE_URL` is server-only: no `NEXT_PUBLIC_` backend URL, and `lib/api.ts` imports `server-only`. | `grep -rn "NEXT_PUBLIC_" frontend --include=*.ts* --include=.env.example` → empty; `grep -n "server-only" frontend/lib/api.ts` → 1 hit |
| RL-11 | No model is downloaded: no `pull` call to the Ollama SDK or API. | `grep -rn "\.pull(\|/api/pull" backend/app` → empty |
| RL-12 | Swagger/OpenAPI UI is disabled when `APP_ENV=production`. | test: `test_docs_disabled_in_production` |
| RL-13 | Containers run as a non-root user. | `grep -n "^USER" backend/Dockerfile frontend/Dockerfile` → one per file, not root |

## Accuracy and data integrity
| ID | Rule | Check |
|---|---|---|
| RL-14 | Settings validation uses exactly the FRD FR-5/FR-8 bounds, the same in backend Pydantic and frontend Zod. The limits are named constants, not literals scattered in code. | test: `test_settings_bounds_*` (backend) and `system.action.test.ts > rejects out-of-range` (frontend) |
| RL-15 | Model name matching follows FR-12: untagged matches `:latest`, tagged must match exactly. | test: `test_model_match_*` |
| RL-16 | Model availability is `UNKNOWN` (never `MISSING`) when Ollama is down. | test: `test_status_ollama_down_models_unknown` |
| RL-17 | `PUT /system/settings` is all-or-nothing: on any error the stored row is unchanged. | test: `test_put_settings_model_missing_saves_nothing`, `test_put_settings_ollama_down_saves_nothing` |
| RL-18 | All timestamps are timezone-aware UTC, written by the app (`datetime.now(UTC)`), never naive. | `grep -rn "datetime.utcnow\|datetime.now()" backend/app` → empty; test: `test_settings_updated_at_is_utc` |
| RL-19 | Restart recovery changes only `PROCESSING` documents and `GENERATING` messages, keeps message `content`, and runs in one transaction. | test: `test_recovery_*` |

## Architecture conventions (spec Part 0)
| ID | Rule | Check |
|---|---|---|
| RL-20 | Backend uses only the Part 0.2 folders under `backend/app/`. None of `api/ core/ models/ schemas/ database/ vectorstore/` exist. | `ls backend/app` |
| RL-21 | Controllers import only services, DTOs, dependencies and exceptions. They never import repositories, entities, `sqlalchemy`, `ollama` or `chromadb`. | `grep -rnE "repository\|model\.entity\|sqlalchemy\|^import ollama\|chromadb" backend/app/controller` → empty |
| RL-22 | Controllers return response DTOs only (`response_model` set on every route). | review each route decorator in `backend/app/controller/*.py` |
| RL-23 | Only `service/ollama_service.py` imports `ollama`; only `service/vector_store_service.py` (and `config/chroma.py` if needed for client construction) import `chromadb`. | `grep -rlnE "^(from\|import) ollama" backend/app` → 1 file; `grep -rln "chromadb" backend/app` → ≤ 2 files as stated |
| RL-24 | Repositories hold data access only: no HTTP exceptions, no Ollama/Chroma calls, no business rules. | `grep -rnE "HTTPException\|ollama\|chromadb\|AppError" backend/app/repository` → empty |
| RL-25 | No `create_all` or other table creation at runtime. The schema comes only from Alembic. | `grep -rn "create_all" backend/app` → empty |
| RL-26 | Alembic migrations match the entities: autogenerate against the migrated DB produces no changes. | test: `test_migrations_match_models` |
| RL-27 | SQLite foreign keys are ON for every connection. | test: `test_sqlite_foreign_keys_enabled` |
| RL-28 | Every FK column and every status or sort column in FRD FR-9 has an index or unique constraint in the migration. | review `backend/alembic/versions/*` against FR-9 |
| RL-29 | Model names, limits, URLs and paths come from `config/settings.py`. No literal `qwen3`, `embeddinggemma`, `11434` or `localhost:8000` outside settings, `.env.example`, docs and tests. | `grep -rnE "qwen3\|embeddinggemma\|11434\|localhost:8000" backend/app frontend --include=*.py --include=*.ts --include=*.tsx -l` → only `backend/app/config/settings.py` |
| RL-30 | Blocking Chroma/file I/O never runs on the event loop: it is wrapped with `asyncio.to_thread` / `run_in_threadpool`. | review `vector_store_service.py`, storage probe |
| RL-31 | Frontend: components never import `services/`; `queryFn`/`mutationFn` call actions only. | `grep -rn "services/" frontend/components frontend/hooks frontend/app --include=*.tsx --include=*.ts \| grep -v "app/api/"` → empty |
| RL-32 | Actions start with `"use server"`, return `ActionResult<T>`, and never throw to callers. | test: `system.action.test.ts > returns error result on ApiError / on network failure` |
| RL-33 | UI uses shadcn/ui and Lucide only. Toasts are called only through `lib/toast.ts`. No other component library. | `grep -rn "from \"sileo\"\|from 'sileo'" frontend --include=*.ts* \| grep -v "lib/toast.ts"` → empty; `package.json` has no HeroUI/MUI/Chakra/antd |
| RL-34 | Status is never shown by colour alone: every badge has an icon and text. | test: `system-status-panel.test.tsx > renders text label per state` |
| RL-35 | Every state in FRD FR-18/FR-19 (loading, error with Retry, success, model missing, offline, backend unreachable) is implemented and rendered. | test: `ollama-status.test.tsx`, `system-status-panel.test.tsx` |
| RL-36 | The sidebar links only to existing routes. In this slice that is `/` only. | test: `app-sidebar.test.tsx > links only to existing routes` |

## Compliance and privacy
| ID | Rule | Check |
|---|---|---|
| RL-37 | No outbound network target except Ollama (`OLLAMA_BASE_URL`) and, from Next.js, `API_BASE_URL`. ChromaDB telemetry is off. No analytics packages. | `grep -rn "anonymized_telemetry=False" backend/app` → 1 hit; no analytics deps in `package.json`/`pyproject.toml`; test: `test_chroma_telemetry_disabled` |
| RL-38 | Logs never contain request or response bodies, document text, prompts, headers or the system prompt. Per-request log fields are limited to FR-7. | test: `test_request_log_fields_only` (captured log keys equal the allowed set) |
| RL-39 | Errors are logged with `error_code` and `request_id`. Exception detail goes to the log only, never to the client. | test: `test_unhandled_error_logged_with_request_id` |

## Testing discipline
| ID | Rule | Check |
|---|---|---|
| RL-40 | Tests never touch real developer data: temp dirs for SQLite, Chroma and uploads via fixtures; `APP_ENV=test`. | `backend/tests/conftest.py` uses `tmp_path`; `grep -rn "storage/" backend/tests` → only `tmp_path`-based paths |
| RL-41 | Ollama is always mocked in automated tests. No test needs a running Ollama. | Tests pass with Ollama stopped (the current machine state) |
| RL-42 | Each FRD item FR-1..FR-20 maps to at least one test in `spec.md`; FR-21..FR-23 have a documented manual or build check. | `spec.md` traceability table |
| RL-43 | Never weaken or delete a failing test to get green. Fix the code, or stop and ask. | review the diff of `tests/` after Stage 03 |
| RL-44 | Commands report real results: `uv run pytest`, `uv run ruff check .`, `pnpm lint`, `pnpm test`, `pnpm build` all clean before Stage 05. | command output in the Stage 04 report |
| RL-45 | Every new dependency is in Part 3.1/3.2 of the spec, or is justified in `docs/decisions.md` (`next-themes`, `ruff`, `vitest`, `@testing-library/*`, `jsdom`). | compare `pyproject.toml` / `package.json` with the spec + decisions |
