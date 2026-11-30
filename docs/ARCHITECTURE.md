# DocuChat Local — Architecture

Single-user, local-first document Q&A. Everything (PDFs, vectors, prompts, answers) stays on the machine. The LLM and the embedding model run in Ollama on the host.

## System

```mermaid
flowchart LR
  subgraph Browser
    UI[React components]
  end
  subgraph Next["Next.js (frontend/)"]
    A[actions/*.action.ts<br/>'use server']
    S[services/*.service.ts<br/>server-only]
    R[app/api/... route handlers<br/>SSE proxy: chat + regenerate]
  end
  subgraph API["FastAPI (backend/app)"]
    C[controller/] --> SV[service/] --> RP[repository/]
    SV --> OS[ollama_service.py]
    SV --> VS[vector_store_service.py]
  end
  UI -- TanStack Query --> A --> S
  UI -- fetch + ReadableStream + AbortController --> R --> S
  S -- HTTP, API_BASE_URL (server-only) --> C
  RP --> DB[(SQLite<br/>Alembic schema)]
  VS --> CH[(ChromaDB<br/>docuchat_chunks, cosine)]
  SV --> FS[(storage/uploads<br/>server-named PDFs)]
  OS --> OL[[Ollama on host<br/>qwen3:8b · embeddinggemma]]
```

The browser never calls FastAPI. Components call **actions**, actions call **services**, and services are the only code that knows backend URLs. The one exception is the SSE chat stream (and regenerate), which go through a Next.js route handler because server actions can't stream or be aborted. See `docs/decisions.md` D-1.

## Backend layers (`backend/app/`)

| Folder | Responsibility |
|---|---|
| `config/` | Settings (pydantic-settings), shared limits, logging (structlog), SQLite engine, ASGI request-context middleware, dependency providers |
| `controller/` | FastAPI routers: HTTP only, response DTOs only |
| `model/entity/` | SQLAlchemy entities (6 tables) |
| `model/dto/{request,response}/` | Pydantic schemas (`extra="forbid"` on requests) |
| `service/` | Business and AI logic, one module per RAG step |
| `repository/` | Data access only |
| `security/` | Upload validation, filename sanitizing, path-traversal guard |
| `exception/` | `AppError` hierarchy and central handlers (spec Part 17 envelope) |
| `utils/` | Stateless helpers (UTC time, SSE frames, titles) |

Rules: controller → service → repository. Only `ollama_service.py` imports the Ollama SDK, and only `vector_store_service.py` imports ChromaDB. Prompts live only in `prompt_builder.py`, context only in `context_builder.py`.

## RAG services

| Step | Module |
|---|---|
| PDF validation | `security/file_validator.py` + `pdf_extraction_service.inspect_pdf` |
| Extraction (page by page, off the event loop) | `pdf_extraction_service.py` |
| Chunking (paragraph-aware, estimated tokens) | `chunking_service.py` |
| Embeddings (batched, one model) | `embedding_service.py` → `ollama_service.embed` |
| Vector storage and search | `vector_store_service.py` |
| Background ingestion (semaphore-bounded) | `document_processor.py` |
| Scope validation and retrieval | `retrieval_service.py` |
| Context (dedupe, rank, `SOURCE n` labels, budget) | `context_builder.py` |
| Prompt (system / fenced context / question) | `prompt_builder.py` |
| Generation (streamed) | `ollama_service.chat_stream` |
| Citation validation | `citation_validator.py` |
| Orchestration and persistence | `chat_service.py` |

## Data

SQLite holds application data: `documents`, `document_chunks`, `conversations`, `messages`, `message_sources` and `app_settings`. ChromaDB holds vectors, with record id = chunk id and metadata `document_id, chunk_id, page_number, chunk_index, document_name, embedding_model`. The collection stores the embedding model name in its metadata; a mismatch with the configured model is reported and the collection is never mixed.

Assistant messages also store their retrieval run (`top_k`, `embedding_model`, `retrieval_duration_ms`, scope), and `message_sources` stores the snapshot of every chunk placed in the context. The Retrieval Inspector reads this stored run and never reruns the search.

## Actors

- **Knowledge Owner**: the local user, no login.
- **AI Runtime**: Ollama on the host. It is checked and listed but never controlled; models are never pulled automatically.
