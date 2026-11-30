# Implementation plan

The process follows `/spec-workflow`. The `foundation` slice went through Stages 01–03 with approval. On 2026-11-29 the user then asked for the rest to be built autonomously, so Phases 2–8 were built in one supervised run and checked together in Stage 05.

| Phase (spec Part 21) | Status |
|---|---|
| 0. Foundation: projects, env, lint, tests, Docker files, docs | Done. Docker build not run here. |
| 1. Database and system services: Alembic, repositories, ChromaDB, storage, Ollama adapter, status | Done and tested |
| 2. Document ingestion: upload, validation, extraction, chunking, embeddings, ChromaDB, list/detail/preview/chunks, reprocess, delete | Done and tested (Ollama mocked) |
| 3. Document UI: dashboard, library, dropzone, polling, detail tabs, delete dialog, reprocess | Done. Build and component tests pass; no visual check. |
| 4. Conversation and RAG engine: conversations, scope, retrieval, context, prompt, SSE, cancel, citations, persistence, regenerate | Done and tested (Ollama mocked) |
| 5. Chat UI: route handlers, `use-chat-stream`, Markdown and code, citations, copy, stop, regenerate | Done. Hook and component tests pass. |
| 6. Retrieval Inspector and settings | Done and tested |
| 7. Quality and security: tests, reviews | Done. Two independent reviewers ran in Stage 05. |
| 8. Release docs: README, api, architecture, workflows, testing, decisions | Done |

## Open items (need the user's machine)

- [ ] Start Ollama, pull `qwen3:8b` and `embeddinggemma`, and run the manual end-to-end test in `docs/testing.md`.
- [ ] Run `docker compose up --build` (Docker commands need interactive approval).
- [ ] Take screenshots for the README.
