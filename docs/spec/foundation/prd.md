# PRD — Slice `foundation` (WHAT)

Each requirement traces to `brd.md`. Field-level behavior, limits and error cases are in `frd.md`.

## Roles
- **Knowledge Owner** (no login) — uses the UI.
- **Developer** — runs and configures the app.
- **AI Runtime** — local Ollama, checked and listed, never controlled (no pulls).

## Features and user stories

### PR-1 Liveness check — BR-1
As a developer, I can call a health endpoint to confirm the API process is up.
- AC: `GET /health` answers 200 without depending on Ollama, ChromaDB or SQLite.

### PR-2 System status — BR-3, BR-4
As the Knowledge Owner, I can see the state of every local component: API, SQLite, ChromaDB, local storage, Ollama, the chat model and the embedding model.
- AC: the endpoint answers even when components are down, and reports each one separately.
- AC: when Ollama is down, model availability is "unknown", not "missing".
- AC: when a model is missing, the response contains the exact install command.
- AC: no filesystem paths, stack traces or internal exception text appear in the response.

### PR-3 Installed models — BR-3, BR-5
As the Knowledge Owner, I can list the models installed in my local Ollama and see which are configured as chat and embedding models.
- AC: if Ollama is unreachable, I get a clear `OLLAMA_UNAVAILABLE` error.

### PR-4 AI and retrieval settings — BR-5
As the Knowledge Owner, I can read and change the chat model, temperature, Top-K, max context characters, chunk size, chunk overlap and system prompt.
- AC: values outside the allowed ranges are rejected with a readable error naming the field.
- AC: the chat model can only be set to a model installed in Ollama.
- AC: the embedding model, context window, similarity metric and Ollama endpoint are visible but read-only.
- AC: the first read creates the settings from the configured defaults.

### PR-5 Local persistence — BR-4, BR-6
The app stores data in SQLite (schema managed only by migrations), vectors in a persistent ChromaDB collection, and files in a local storage folder.
- AC: storage folders are created automatically if missing.
- AC: data is still there after a restart.
- AC: if the database schema is not migrated, the status says so and gives the migrate command.
- AC: the vector collection records its embedding model; a mismatch with the configured model is reported, never silently mixed.

### PR-6 Restart recovery — BR-4
After a restart, documents left mid-processing and assistant messages left mid-generation are marked failed with an explanation.
- AC: interrupted documents become eligible for reprocessing.
- AC: partial assistant content is kept.

### PR-7 Consistent errors and safe logging — BR-2, BR-6
Every error uses one JSON envelope with a code, a message and optional details. Logs are structured and never contain document text, prompts or secrets.
- AC: unexpected errors return a generic message and no stack trace.
- AC: every response carries a request ID that also appears in the logs.

### PR-8 Configuration — BR-1, BR-5
All tunables (model names, limits, paths, URLs, CORS) come from environment variables with sensible defaults, documented in `.env.example`.
- AC: invalid configuration stops startup with a message naming the variable.

### PR-9 App shell — BR-3, BR-6
The UI has a persistent sidebar with the logo, a Dashboard link and a live Ollama status indicator. Dark theme is the default; a light theme can be chosen and is remembered.
- AC: the sidebar only links to pages that exist.
- AC: status refreshes on its own and when the window regains focus.
- AC: it works on mobile (the sidebar collapses into a sheet).

### PR-10 System status home page — BR-3
The home page `/` welcomes the user, explains the product in one line, and shows real system status with install instructions when something is missing.
- AC: it has loading (skeleton), error (with a working Retry) and "all good" states, and contains no hardcoded data.

### PR-11 Frontend data flow — BR-2, BR-6
The frontend follows component -> action -> service -> backend. The backend URL is server-only.
- AC: the browser never calls FastAPI directly.
- AC: actions return `{ success, data, error }` with readable messages.

### PR-12 Docker — BR-1
`docker compose up --build` starts the backend and frontend with persistent storage. The backend reaches Ollama on the host.

### PR-13 Project docs — BR-1, BR-6
`docs/ARCHITECTURE.md` (with a Mermaid diagram), `docs/implementation-plan.md`, `docs/decisions.md` (including both Part 0.3 exceptions) and `docs/testing.md` exist and match the code.

## Business rules
- The same embedding model is used for indexing and querying. Changing it requires a reindex, so it is read-only in settings (spec 3.3).
- Models are never downloaded, and a missing model is never replaced by another (spec 3.3).
- Similarity is reported as raw cosine distance, never as a percentage or confidence (spec 7.2). Here this only fixes the label of the read-only metric field.

## Non-functional needs
- **Privacy:** only two outbound targets: Ollama at `OLLAMA_BASE_URL`, and the backend at `API_BASE_URL` (from the Next.js server). ChromaDB telemetry is disabled.
- **Resilience:** every call to Ollama has a timeout. A failure in one component never breaks the status endpoint.
- **Security:** CORS is restricted to configured origins, and stack traces are hidden.
- **Accessibility:** visible focus states and accessible contrast in both themes. Status is never shown by colour alone.
- **Performance:** status checks run concurrently and finish within the Ollama status timeout plus a small margin.
