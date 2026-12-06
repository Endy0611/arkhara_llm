# API

- **Base:** `http://localhost:8000`, with the prefix `/api/v1` everywhere except `/health`.
- **OpenAPI:** interactive docs at `/docs` (disabled when `APP_ENV=production`).
- **IDs:** UUIDs. A malformed id returns 422 `VALIDATION_ERROR`.
- **Times:** UTC ISO-8601.

## Errors

```json
{ "error": { "code": "OLLAMA_UNAVAILABLE", "message": "The local AI runtime is unavailable.", "details": null } }
```

Every response carries an `X-Request-ID` header. Responses never include stack traces or filesystem paths.

| Code | HTTP | When |
|---|---|---|
| `VALIDATION_ERROR` | 422 | Bad body, query or path (`details: [{field, message}]`) |
| `INVALID_CONFIGURATION` | 422 | Bad settings body, or embedding-model mismatch in the vector index |
| `INVALID_FILE` | 422 | Not a PDF, empty, malformed, encrypted, no text, scanned, too many files |
| `FILE_TOO_LARGE` | 413 | Over `MAX_UPLOAD_SIZE_MB` |
| `DUPLICATE_DOCUMENT` | 409 | Same SHA-256 already uploaded, or twice in one batch |
| `DOCUMENT_BUSY` | 409 | Reprocess or delete while `PROCESSING` |
| `DOCUMENT_NOT_FOUND` / `CONVERSATION_NOT_FOUND` / `MESSAGE_NOT_FOUND` | 404 | Unknown id |
| `MESSAGE_BUSY` | 409 | Regenerating an answer that is still generating |
| `NO_READY_DOCUMENTS` | 422 | Scope `all` with no `READY` documents |
| `OLLAMA_UNAVAILABLE` | 503 | Ollama unreachable or timed out |
| `MODEL_NOT_FOUND` | 422 | Model not installed (`details: {model}`) |
| `EMBEDDING_FAILED` / `GENERATION_FAILED` | 502 | Invalid model response |
| `RETRIEVAL_FAILED` / `STORAGE_ERROR` / `INTERNAL_ERROR` | 500 | Local failure |
| `NOT_FOUND` / `METHOD_NOT_ALLOWED` | 404 / 405 | Unknown route or method |
| `FORBIDDEN_ORIGIN` | 403 | State-changing request from a browser origin not in `CORS_ORIGINS` |
| (plain 400) | 400 | `Host` header not in `ALLOWED_HOSTS` |

Request bodies over (`MAX_UPLOAD_SIZE_MB` × `MAX_UPLOAD_FILES` + 1 MB) are rejected with 413 `FILE_TOO_LARGE`, even when they are streamed without a `Content-Length` header.

## System

| Method | Path | Response |
|---|---|---|
| GET | `/health` | `{status:"ok", app_name, version}` |
| GET | `/api/v1/system/status` | Always 200. `api, sqlite, chroma, storage, ollama{status,message,base_url}, chat_model{name,availability,install_command}, embedding_model{…}, checked_at`. `availability` is `AVAILABLE`, `MISSING` or `UNKNOWN` (`UNKNOWN` when Ollama is down). |
| GET | `/api/v1/system/backup` | `application/zip` attachment `akkhara-backup-YYYYMMDD-HHMMSS.zip`: `database/docuchat.db` (SQLite online-backup snapshot), `uploads/*.pdf`, `manifest.json`. No vectors, `.env` or MCP config. |
| GET | `/api/v1/system/models` | `{models:[{name,size_bytes,modified_at,family,parameter_size}], chat_model, embedding_model}`, or 503 |
| GET | `/api/v1/system/settings` | Editable fields plus read-only `embedding_model, context_window, similarity_metric:"cosine", max_top_k, ollama_base_url, updated_at` |
| PUT | `/api/v1/system/settings` | All editable fields required, see below. 422 `INVALID_CONFIGURATION` or `MODEL_NOT_FOUND`, 503 if the model changed while Ollama is down. All-or-nothing. |

Editable settings limits:

| Field | Allowed values |
|---|---|
| `chat_model` | 1–200 chars, must be installed if changed |
| `temperature` | 0–2 |
| `top_k` | 1–10 |
| `max_context_characters` | 1,000–100,000 |
| `chunk_size` | 200–2,000 |
| `chunk_overlap` | 0 to less than `chunk_size / 2` |
| `system_prompt` | 1–8,000 chars |

## Documents

| Method | Path | Notes |
|---|---|---|
| POST | `/api/v1/documents/upload` | `multipart/form-data`, field `files` (1–5). Returns 200 `{items:[{filename,id,status:"PROCESSING"\|"REJECTED",message,error_code}], accepted, rejected}`. Processing runs in the background. |
| GET | `/api/v1/documents?page&size&search&status` | `{items, total, page, size, counts:{total,ready,processing,failed,outdated}}`. `outdated` = READY documents indexed with a different embedding model. Search is a case-insensitive filename match. |
| GET | `/api/v1/documents/{id}` | Document (no stored path) |
| GET | `/api/v1/documents/{id}/chunks?page&size` | `{items:[{id,page_number,chunk_index,content,token_count,token_count_estimated:true,character_count}], total, page, size}` |
| GET | `/api/v1/documents/{id}/preview` | `{document_id, page_count, pages:[{page_number,text}], truncated}` |
| POST | `/api/v1/documents/{id}/reprocess` | 202 `{id, status:"PROCESSING", message}`. Uses the current chunk settings. |
| POST | `/api/v1/documents/sample` | Adds the built-in 2-page sample PDF (`akkhara-sample.pdf`) through the normal upload path. 200 with the same shape as upload, or 409 `DUPLICATE_DOCUMENT`. |
| POST | `/api/v1/documents/reprocess-all` | 202 `{queued, skipped}`. Reprocesses every document that is not `PROCESSING`. |
| GET | `/api/v1/documents/{id}/pages/{n}/image?chunk_id&zoom` | `image/png` of PDF page `n`. With `chunk_id`, the chunk's text is highlighted. `zoom` 1.0–3.0 (default 1.5). 404 `DOCUMENT_NOT_FOUND`, 422 `VALIDATION_ERROR` for a bad page or zoom. |
| DELETE | `/api/v1/documents/{id}` | 204. Order: vectors → chunks → message sources → file → record. If vector or file removal fails, the record is kept and a `STORAGE_ERROR` is returned so you can retry. |

Example upload item: `{"filename":"java-oop.pdf","id":"…","status":"PROCESSING","message":"Document accepted for processing","error_code":null}`.

## Conversations

| Method | Path | Notes |
|---|---|---|
| POST | `/api/v1/conversations` | Body `{title?}`. Returns 201. The default title "New conversation" is replaced by the first question (truncated deterministically). |
| GET | `/api/v1/conversations?page&size` | Newest activity first |
| GET / PATCH / DELETE | `/api/v1/conversations/{id}` | PATCH `{title}`. DELETE (204) cascades to messages. |
| GET | `/api/v1/conversations/{id}/export` | `text/markdown` attachment: title, each message, sources (label, document, page, raw cosine distance) and tools used. Unicode titles use `filename*=UTF-8''...`. |
| GET | `/api/v1/conversations/{id}/messages` | `{items:[{id, role, content, status, model_name, error_code, parent_message_id, document_scope, document_ids, sources:[{label,rank,document_id,document_name,chunk_id,page_number,cosine_distance,cited}], created_at, updated_at}]}` |

## Chat (SSE)

`POST /api/v1/conversations/{id}/messages`, for example:

```json
{ "question": "What is dependency injection?", "document_scope": "selected", "document_ids": ["…"], "top_k": 3 }
```

- `document_scope "all"` requires an empty `document_ids`. `"selected"` requires 1–50 ids, all existing and `READY`.
- `top_k` defaults to the settings value.
- Validation errors return JSON before the stream opens.

The stream sends `text/event-stream` events in this order:

```
event: metadata   data: {"message_id","user_message_id","conversation_id","retrieval_count","model"}
event: token      data: {"content":"…"}                      (repeated)
event: sources    data: {"items":[{label,rank,document_id,document_name,chunk_id,page_number,cosine_distance,cited}]}
event: done       data: {"status":"COMPLETE","content":"<validated answer>","invalid_citations":[…]}
```

The stream ends instead with `event: error` `{code, message}` (message stored as `FAILED` with partial content), or `event: cancelled` `{status:"CANCELLED", content}`.

When nothing relevant is found, the model is not called. The answer is a fixed "could not find relevant information" message with `retrieval_count: 0` and empty `sources`.

| Method | Path | Notes |
|---|---|---|
| POST | `/api/v1/messages/{id}/regenerate` | SSE. Replaces the answer in place, reusing the original question, scope and Top-K. |
| POST | `/api/v1/messages/{id}/cancel` | `{message_id, cancelled}`. Stops a running generation. |
| GET | `/api/v1/messages/{id}/retrieval` | The stored retrieval run, see below. The search is never rerun. |

Retrieval run fields: `{message_id, question, embedding_model, top_k, retrieved_count, retrieval_duration_ms, similarity_metric:"cosine", distance_note, document_scope, document_ids, chunks:[{rank,label,chunk_id,document_id,document_name,page_number,cosine_distance,content,embedding_model,cited}]}`.

`cosine_distance` is ChromaDB's raw distance: lower means closer. It is never a similarity percentage or a confidence.

The new field `match_type` says how hybrid search found a chunk (decision D-22):
- **Values:** `"vector"`, `"keyword"` or `"both"`. It is `null` for answers stored before migration 0003.
- **Where it appears:** message `sources[]`, the `sources` SSE event and the Inspector `chunks[]`.
- **Distances:** keyword-only hits still carry a real cosine distance, computed from their stored embedding.

## Tools and MCP (decision D-19)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/v1/tools` | `{tools_enabled, internet_tools_enabled, chat_model, model_supports_tools, notice, tools:[{name,description,source,internet,available}], mcp_servers:[{name,transport,internet,status,error,tool_count}], mcp_config_file}` |
| PUT | `/api/v1/tools/settings` | Body `{tools_enabled, internet_tools_enabled}`. Returns the same shape as GET. |

When tools are active, the chat stream adds these:
- `metadata` gains `tools_enabled`, `internet_tools_enabled` and `tools_notice`.
- `event: tool` frames arrive between tokens, twice per call (status `running`, then `done` or `error`): `{id, name, source, internet, arguments, status, summary, duration_ms}`.
- Stored messages carry the same list in `tool_calls`.

Built-in tools: `calculator`, `current_datetime`, `list_documents` (local); `get_news`, `fetch_web_page` (internet, off by default). MCP tools are named `mcp_<server>__<tool>`.

## Bots and the public API (RAG Studio, decision D-30)

The complete contract (every field, limit and check order) is in [rag-studio.md](rag-studio.md). Summary:

**Admin** (`/api/v1`, private): `GET/POST /bots`, `GET/PUT/DELETE /bots/{id}`, `PUT /bots/{id}/documents`, `PUT /bots/{id}/origins`,
`POST /bots/{id}/status` (`PUBLISHED` needs a READY document, an active key and an allowed website, else 422 `BOT_NOT_READY`),
`POST /bots/{id}/keys` (the full key is returned once; at most 5 active), `DELETE /bots/{id}/keys/{key_id}`, `GET /bots/{id}/embed`,
`GET /bots/{id}/stats`, `GET /bots/{id}/conversations` and its messages, and `POST /bots/{id}/playground/messages` (SSE).

**Public** (`/public/v1`, the only part exposed to the internet): `GET /widget.js`, `GET /bots/{bot_id}/config`,
`GET /bots/{bot_id}/history?visitor_id=` (roles are `USER` / `ASSISTANT`), `POST /bots/{bot_id}/chat` (SSE: `metadata`, `token`, optional
`sources` with `{label (number), document_name, page_number}`, then `done` or `error`). Every call needs the `X-Bot-Key` header and an `Origin`
on the bot's allowed list. Preflight returns 204 for an allowed origin and 403 otherwise. Body limit 8 KB; question 1–1000 characters.

New error codes: `BOT_NOT_FOUND` 404, `BOT_NOT_READY` 422, `INVALID_ORIGIN` 422, `INVALID_BOT_KEY` 401, `BOT_UNAVAILABLE` 403, `FORBIDDEN_ORIGIN` 403,
`RATE_LIMITED` 429 and `BOT_BUSY` 503 (both with `Retry-After`), `REQUEST_TOO_LARGE` 413.