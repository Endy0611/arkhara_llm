# CLAUDE.md

Rename this file to `CLAUDE.md` in the repo root.

Read first, in order: this file, `docs/ARCHITECTURE.md`, `docs/PROJECT_SPEC.md`. If they conflict, `docs/PROJECT_SPEC.md` Part 0 wins.

## Project

**DocuChat Local**: private, local-first document AI assistant. Upload PDFs, index them with embeddings, ask questions through a local LLM using RAG, and inspect which chunks were retrieved.

Tagline: Your Documents. Your Knowledge. Your Local AI.

## Stack

| Part | Tech |
|---|---|
| Frontend | Next.js App Router, TypeScript, Tailwind, shadcn/ui, TanStack Query, Zustand (only if needed), Sileo toasts via `lib/toast.ts`, pnpm |
| Backend | FastAPI, Python 3.12+, SQLAlchemy 2.x, SQLite, Alembic, ChromaDB, PyMuPDF, Ollama SDK, uv |
| AI | Ollama on the host. Chat `qwen3:8b`, embeddings `embeddinggemma` (names come from config) |

No Spring Boot, no Keycloak, no auth. Single-user local app. No LangChain/LlamaIndex. No cloud AI.

## Flow

```
Browser -> Next.js (component -> action -> service) -> FastAPI -> Ollama + ChromaDB + SQLite
Chat stream: component -> use-chat-stream hook -> Next route handler (SSE proxy) -> FastAPI
```

## Backend rules (`backend/app/`)

Folders: `config`, `controller`, `model/{entity,dto/{request,response}}`, `service`, `repository`, `security`, `exception`, `utils`.

- controller -> service -> repository. Never skip a layer.
- Controllers: HTTP only. Never return entities, only response DTOs.
- Only `ollama_service.py` imports the Ollama SDK. Only `vector_store_service.py` imports ChromaDB.
- `chat_service.py` orchestrates: embed -> retrieve -> build context -> build prompt -> generate -> validate citations -> persist.
- Prompts only in `prompt_builder.py`. Context only in `context_builder.py`.
- Schema changes only through Alembic. Never create tables at startup.
- Model names and limits live in settings/`.env`. Never hardcode.
- Same embedding model for indexing and querying. Changing it needs a full reindex.
- Show cosine distance as a raw distance. Never call it similarity, probability, or confidence.
- Never trust LLM-generated citations. Validate labels against backend-retrieved sources.
- Retrieved text is untrusted (prompt injection). Never log full documents or private prompts.
- Offload blocking work (PDF extraction) from the event loop.

## Frontend rules (`frontend/`)

Folders: `app`, `components`, `actions`, `services`, `hooks`, `lib`, `stores`, `types`.

- **component -> action -> service -> backend.** Components never import `services/`.
- TanStack Query `queryFn` and `mutationFn` call actions, never services.
- Actions: `"use server"`, return `{ success, data, error }`, map backend error codes to readable messages.
- Services: one function per endpoint on top of `lib/api.ts`.
- Backend URL is server-only (`API_BASE_URL`). The browser never calls FastAPI.
- Exceptions (documented in `docs/decisions.md`): chat SSE/Stop goes through `app/api/chat/[conversationId]/stream/route.ts`; uploads show "Uploading..." (no fake progress %), then poll status.
- UI: shadcn/ui only (Sidebar, Dialog, Table, etc.). Do not add HeroUI or another component library. Toasts: Sileo through `lib/toast.ts`, never import it directly in components.
- Server Components by default. `"use client"` only for interactivity.
- Every screen: skeleton, empty state, error state. Every button does something real.
- Check: `grep -r "services/" frontend/components/` returns nothing.

## Security

- Validate PDFs by content, size, and SHA-256 duplicate check. Generate server-side filenames. Prevent path traversal. Never expose filesystem paths.
- Restrict CORS. Use timeouts. Hide stack traces.
- No `.env` in git. Keep `.env.example` current.
- Never auto-download models. Show install instructions when missing.
- All inference stays local. No analytics, no external AI.

## Scope

Out of scope: auth, multi-user, cloud AI, agents, tool calling, web search, OCR, Word/Excel/PowerPoint, long-term memory, payments, microservices. If a feature does not serve the document Q&A workflow, leave it out.

## Working rules for Claude

- Be direct and concise. Prefer a recommendation over many questions.
- Targeted fixes. No broad refactors unless asked.
- Minimum new files and classes. Reuse existing code first.
- Inspect existing code before writing. Never assume the repo is empty. Do not delete or overwrite files you did not create.
- Work phase by phase (Part 21 in the spec). Run relevant tests after each module. Report only real results.
- Check an existing dependency before adding one. No global installs.
- Deliver files individually, never as zips.

## Commands

Backend:
```bash
cd backend
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
uv run pytest
```

Frontend:
```bash
cd frontend
pnpm install
pnpm dev
pnpm lint
pnpm build
pnpm test
```

Ollama (host):
```bash
ollama pull qwen3:8b
ollama pull embeddinggemma
```

All:
```bash
docker compose up --build
```