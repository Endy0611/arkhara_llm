# អក្ខរា (Akkhara)

**Your Documents. Your Knowledge. Your Local AI.**

អក្ខរា is a private, local-first document assistant. You upload PDFs, it indexes them with embeddings in a local vector database, and you ask questions answered by a language model running on your own machine. Every answer cites its sources, and the **Retrieval Inspector** shows exactly which chunks were used.

## Why

Information lives in PDFs: course notes, manuals, books, papers, reports. Keyword search misses meaning, and cloud chatbots mean sending private documents to someone else's servers. អក្ខរា lets you ask questions in plain language, and your documents never leave your machine. Internet tools are opt-in and clearly marked.

## Features

- **Documents.** Drag-and-drop PDF upload (up to 5 files, 20 MB each). The server validates content, size and SHA-256 duplicates. Processing status updates live, and each document has a detail view with extracted text and chunks, plus reprocess and delete.
- **RAG chat.** Answers stream from `qwen3:8b`, rendered as Markdown with code highlighting and validated `[SOURCE n]` citations. You can search all documents or selected ones, and use copy, stop and regenerate.
- **Hybrid search and follow-ups.** Meaning search and keyword search are combined, so exact terms, codes and Khmer words are found. Follow-up questions like "explain that more" use the last few turns.
- **Retrieval Inspector.** For any answer: the question, embedding model, Top-K, retrieval time, and every chunk used, with rank, file, page, **raw cosine distance** and text.
- **Settings.** Installed models, chat model, temperature, Top-K, context budget, chunking and system prompt. Missing models show install instructions; nothing is ever downloaded automatically.
- **Dashboard.** Real counts, recent documents and conversations, and local system health.
- **Tools and MCP (opt-in).** The model can call tools while it answers.
  - **Local tools, on by default:** calculator, date and time, your document list.
  - **Internet tools, off until you switch them on:** news search and reading a web page.
  - **MCP servers:** you list them in `backend/mcp_servers.json`. Each tool call shows up as a chip above the answer, and online calls are marked.
  - **Model requirement:** tools need a model that can call them (`qwen3:8b`, `qwen2.5-coder:7b`). `gemma3:4b` cannot. See [decision D-19](docs/decisions.md).

- **See the source.** Click a citation, open the Retrieval Inspector, and press "View page" to see the real PDF page with the cited passage highlighted.
- **First-run checklist.** The dashboard checks Ollama and the models, shows the exact install commands, and can add a sample PDF so you can try it in a minute.
- **Chat with one document, export and backup.** A button on each document starts a chat scoped to it. Export a conversation as Markdown, and download a backup zip (database and PDFs) from Settings.
- **RAG Studio: publish a bot anywhere.** Build a bot from chosen documents (prompt, look, welcome message), test it in a playground, then copy one `<script>` line onto any website to get a chat bubble that answers from that bot's documents with sources. Each bot has its own key, a list of allowed websites, rate limits and a kill switch. Runs on a server with HTTPS: see [docs/deployment.md](docs/deployment.md) and [docs/rag-studio.md](docs/rag-studio.md).
- **English / ខ្មែរ interface.** Switch with the language button in the top bar. Your choice is remembered in this browser. Error messages and the deeper settings fields are still English.
- **Modern UI.**
  - Light and dark themes in gray, light blue and light orange.
  - A sidebar that collapses to icons (button or Ctrl+B).
  - Animated uploads.
  - Suggestion chips when a chat is empty.
  - The Geist font, with a Khmer fallback font.

### MCP servers

Copy `backend/mcp_servers.example.json` to `backend/mcp_servers.json`, enable the servers you want, and restart the backend. Mark a server `"internet": false` only if it never goes online. The file is gitignored because it can hold tokens. Servers can't be added from the browser.

<!-- Screenshots: add docs/screenshots/*.png after running the app locally. -->

## Tech stack

| Part | Technology |
|---|---|
| Frontend | Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS 4, shadcn/ui, TanStack Query, Zod, React Markdown, React Dropzone, Sileo, pnpm |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2 (async), SQLite + Alembic, ChromaDB, PyMuPDF, Ollama SDK, structlog, uv |
| AI | Ollama on the host: `qwen3:8b` (chat), `embeddinggemma` (embeddings) |

## Architecture

```
Browser ─▶ Next.js (component → server action → service) ─▶ FastAPI ─▶ Ollama · ChromaDB · SQLite · files
Chat:     use-chat-stream ─▶ Next route handler (SSE proxy) ─▶ FastAPI
```

The browser never talks to FastAPI directly. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the diagram and layers, [docs/workflows.md](docs/workflows.md) for the ingestion and Q&A flow, and [docs/decisions.md](docs/decisions.md) for the reasons behind them.

### RAG pipeline

1. **Ingestion:** PDF → validation → PyMuPDF page extraction → paragraph-aware chunking (about 800 estimated tokens, 120 overlap, never across pages) → EmbeddingGemma (batched) → ChromaDB (`cosine`).
2. **Question answering:** question → query embedding → Top-K search over Ready documents → dedupe and label `SOURCE n` within a character budget → fenced prompt → Qwen 3 streams the answer → citations validated against the retrieved sources → everything persisted.

If nothing relevant is found, the model isn't called and the app says so.

### Database

- **SQLite** (through Alembic migrations): `documents`, `document_chunks`, `conversations`, `messages` (each answer stores its retrieval run), `message_sources` (snapshots of the chunks behind each answer) and `app_settings`.
- **ChromaDB:** vectors.

## Project layout

```
backend/   FastAPI app (config, controller, model/{entity,dto}, service, repository, security, exception, utils), alembic/, tests/
frontend/  Next.js app (app/, components/, actions/, services/, hooks/, lib/, types/)
docs/      ARCHITECTURE, api, workflows, testing, decisions, implementation-plan, spec/
docker-compose.yml
```

## Prerequisites

- **Ollama** installed on the host: https://ollama.com/download
- **Python 3.12+** with **uv**: https://docs.astral.sh/uv/
- **Node.js 22** with **pnpm**: `corepack enable`
- Optional: **Docker Desktop**

### Install the models

Run these once; the app never pulls models by itself:

```bash
ollama pull qwen3:8b
ollama pull embeddinggemma
```

Ollama must be running: `ollama serve`, or start the Ollama app on Windows or macOS.

## Configuration

| File | Purpose |
|---|---|
| `backend/.env.example` | All backend settings: model names, limits, paths, CORS, timeouts. Copy to `backend/.env` to override. Defaults work as-is. |
| `frontend/.env.example` | `API_BASE_URL` (server-only). Copy to `frontend/.env.local`. |
| `.env.example` | Docker Compose overrides |

**The embedding model is part of the index.** If you change `OLLAMA_EMBEDDING_MODEL` after indexing, the status page reports the mismatch. Delete `backend/storage/chroma` and reprocess your documents.

## Quick start

From PowerShell, with Ollama running: `.\start.ps1` (or `.\start.ps1 docker`). It opens one window for the backend and one for the frontend.

From Git Bash:

```bash
./start.sh            # backend + frontend on this PC
./start.sh docker     # docker compose up --build
OLLAMA_CHAT_MODEL=qwen2.5-coder:7b ./start.sh   # pick another installed chat model
```

The script checks that Ollama is running and that both models are installed (default chat model `gemma3:4b`, embedding `embeddinggemma`); it never pulls models. Ctrl+C stops everything.

## Run locally

Backend:

```bash
cd backend
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend, in a second terminal:

```bash
cd frontend
pnpm install
cp .env.example .env.local        # Windows PowerShell: Copy-Item .env.example .env.local
pnpm dev
```

Open http://localhost:3000. The API docs are at http://localhost:8000/docs.

**Windows notes.** Run the commands in PowerShell or Git Bash. If `ollama` isn't on your PATH, start the Ollama app from the Start menu. Local data is stored in `backend\storage\`.

## Docker

```bash
docker compose up --build
```

- Ollama keeps running on the host. The backend reaches it at `http://host.docker.internal:11434`; on Linux the compose file maps that name with `host-gateway`.
- Data lives in the `docuchat-storage` volume.
- The frontend calls the backend at `http://backend:8000/api/v1` inside the compose network.

## Testing

End-to-end tests (real browser, fake Ollama, no models needed): `cd frontend && pnpm exec playwright install chromium` once, then `pnpm e2e`. A proposed GitHub Actions workflow is in `docs/ci/github-actions-ci.yml`; copy it to `.github/workflows/ci.yml` to enable it.


```bash
cd backend && uv run pytest -q && uv run ruff check .
cd frontend && pnpm test && pnpm lint && pnpm build
```

Ollama is mocked in automated tests. See [docs/testing.md](docs/testing.md) for coverage, the manual end-to-end checklist and recorded results.

## Privacy

- Your PDFs, extracted text, embeddings, questions, prompts and answers are stored only on this machine: in `backend/storage/`, or the Docker volume.
- All inference goes to your local Ollama (`OLLAMA_BASE_URL`). There are no cloud AI providers, analytics or tracking. ChromaDB telemetry is disabled, and fonts are system fonts, so nothing is downloaded.
- Retrieved document text is treated as untrusted: it is fenced in the prompt and can't override instructions. Citations are checked against what was actually retrieved.

## Known limitations

- No OCR: scanned or image-only PDFs are rejected with a clear message.
- Token counts are estimates (about 4 characters per token); no exact Qwen tokenizer is used.
- Each question is answered from retrieval only; earlier chat turns are not included in the prompt.
- Single user, single process. Cancellation state lives in memory.
- Answer quality and speed depend on your hardware and model. No benchmarks are claimed.

## Future improvements

OCR for scanned PDFs, hybrid keyword and vector search, re-ranking, optional chat history in prompts, exact token counting, export of conversations.

## API

See [docs/api.md](docs/api.md), or OpenAPI at `/docs` while the backend runs in development mode.
