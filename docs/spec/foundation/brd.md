# BRD — Slice `foundation` (WHY)

Source: `docs/PROJECT_SPEC.md` Parts 0, 1, 2, 3, 11, 15, 16, 17, 19, 21 (Phase 0 + Phase 1). This file states business intent only; behavior lives in `prd.md` / `frd.md`.

## Problem
DocuChat Local has no running code. Every later capability (ingestion, RAG chat, Retrieval Inspector) needs a stable, private, local runtime underneath it: configuration, persistence, error handling, a working link to the local AI runtime, and an app shell. Without that, later slices would each invent their own plumbing, and failures (Ollama down, model missing, interrupted work after a restart) would surface as crashes or silent lies.

## Business goals
| ID | Goal |
|---|---|
| BR-1 | A developer can clone the repo and start backend, frontend, or the whole stack with the documented commands, on Windows and with Docker. |
| BR-2 | Privacy: documents, questions, prompts and embeddings never leave the machine. No cloud AI, no analytics, no telemetry. |
| BR-3 | The Knowledge Owner can see at a glance whether the local AI runtime and the required models are ready, and how to fix it when they are not. |
| BR-4 | Application data survives restarts, and work that was interrupted by a restart is never presented as finished. |
| BR-5 | AI and retrieval behavior can be tuned within safe limits without editing code. |
| BR-6 | The codebase is portfolio quality: the layering and conventions in Part 0 are visible and checkable by a reviewer. |

## Value and success metrics
- `uv run pytest`, `pnpm test`, `pnpm lint`, `pnpm build` all pass (BR-1, BR-6).
- `uv run alembic upgrade head` creates the schema on an empty machine; the backend never creates tables by itself (BR-4, BR-6).
- With Ollama stopped, the UI says "Ollama offline" and shows the install/start instructions instead of erroring (BR-3).
- With a required model not installed, the UI names the missing model and shows the exact `ollama pull` command (BR-3).
- A code search shows no outbound network clients other than the configured Ollama URL and the internal frontend-to-backend URL (BR-2).
- `grep -r "services/" frontend/components/` returns nothing (BR-6).

## Stakeholders
- **Knowledge Owner** — the single local user.
- **Developer / portfolio reviewer** — installs, runs and reads the code.
- **AI Runtime** — local Ollama on the host (internal actor, not a user).

## Constraints
- Spec Part 0 wins over any other rule. FastAPI only, no auth, single user.
- `.claude/rules/*` that target Spring Boot, Keycloak, JPA, Flyway or RabbitMQ do not apply (decision of 2026-11-29); their intent is mapped in `rules.md`.
- Host OS is Windows 11; Ollama runs on the host, not in Docker.
- Models are never downloaded automatically.
- Toolchain found: Python 3.12, uv 0.13, Node 22.14, pnpm 12.15, Docker 29.

## Out of scope for this slice
PDF upload/processing, document pages, conversations, chat, streaming, Retrieval Inspector, the Settings page UI, full dashboard statistics (all in later slices). Product-level exclusions from spec Part 2.3 apply permanently.
