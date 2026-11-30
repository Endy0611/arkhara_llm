# Workflows

## Ingestion

1. The user drops PDFs in `/documents`. React Dropzone checks the extension, the 20 MB size limit and the 5-file limit.
2. `uploadDocumentsAction(FormData)` calls `document.service.uploadDocuments`, which calls `POST /documents/upload`. The UI shows "Uploading...".
3. For each file, `DocumentService` does the following:
   - sanitizes the display name and checks the `.pdf` extension;
   - reads at most size + 1 bytes;
   - checks the `%PDF-` header and computes SHA-256, rejecting duplicates (in the database or in the same batch);
   - opens the file with PyMuPDF in a thread (rejects encrypted files, files with no pages, and files with no text or only scanned images);
   - saves it as `<uuid>.pdf` through the path guard;
   - inserts a document row with status `PROCESSING`, chunk settings copied from `app_settings`, and the configured embedding model.
4. A FastAPI background task runs `DocumentProcessor.process_many`. A semaphore (`MAX_CONCURRENT_PROCESSING`, default 1) limits how many documents process at once. For each document:
   - extract text page by page (off the event loop) and normalize whitespace per layout block;
   - chunk each page: paragraphs, then sentences, then words; small paragraphs are merged and overlap is kept, but chunks never cross pages. IDs look like `<doc>_page0001_chunk0001`;
   - embed in batches (`EMBEDDING_BATCH_SIZE`) using the document prefix, and validate the count and dimensions;
   - in ChromaDB, delete any old vectors for the document, then upsert the new ones with metadata;
   - in SQLite, replace the chunk rows and set the status to `READY` with the counts and processing duration.
5. On any failure, the vectors are cleaned up, chunks are removed, and the status becomes `FAILED` with a readable `error_message`.
6. The UI polls every 2 s while anything is `PROCESSING`.
7. On restart, any `PROCESSING` document becomes `FAILED` ("interrupted by an application restart") and can be reprocessed.

## Question answering

1. In `/chat/[id]` the user picks a scope (all Ready documents, or selected ones) and a Top-K, then types a question.
2. `use-chat-stream` POSTs to `/api/chat/[id]/stream`. The route handler validates the body with Zod and proxies the request to FastAPI, passing the abort signal through.
3. `ChatService.prepare_question` does the following:
   - validates the conversation and the scope (all ids exist, are `READY`, and were indexed with the same embedding model);
   - inserts the user message and an assistant message with status `GENERATING`;
   - sets the conversation title from the first question.

   Errors at this point return JSON (for example 422 `NO_READY_DOCUMENTS`).
4. `ChatService.stream` then runs the pipeline:
   1. Embed the question with the query prefix and search ChromaDB, filtered by document ids and embedding model, for the Top-K hits sorted by distance.
   2. Build the context: drop near-duplicates, keep the original rank, label sources `SOURCE 1..n`, and stay within `max_context_characters`. Store the snapshots in `message_sources` and the retrieval duration on the message. Send `metadata`.
   3. If there are no sources, send the fixed no-results answer and finish. The model is not called.
   4. Otherwise build the prompt (system turn, fenced context, question, response requirements) and stream `qwen3:8b` tokens with `num_ctx` and `temperature`. Each token becomes a `token` event.
   5. Validate citations: keep `[SOURCE n]` only for labels the backend supplied, and mark cited sources. Persist the answer as `COMPLETE`, then send `sources` and `done` with the validated text.
5. Stop: the hook calls `cancelGenerationAction`, the backend sees the cancel flag, stores `CANCELLED` with the partial text, and sends `cancelled`. If the connection is still open 1.5 s later, it is aborted, and the disconnect handler also stores `CANCELLED`.
6. Errors (Ollama down, model missing, generation failure) send an `error` event and store `FAILED` with the partial text.
7. After the stream ends, the hook refetches the messages, so the stored version is what stays on screen.
8. "Inspect retrieval" opens the Retrieval Inspector drawer, which loads the stored run from `GET /messages/{id}/retrieval`. Clicking a citation opens the drawer focused on that source.
9. "Regenerate" streams through `/api/messages/[id]/regenerate`. It reuses the stored question, scope and Top-K, and replaces the answer in place.

## Delete a document

1. Vectors are deleted in ChromaDB. If this fails, a `STORAGE_ERROR` is returned and nothing else changes.
2. Chunk rows and message-source rows are deleted.
3. The stored PDF is removed. If this fails, a `STORAGE_ERROR` is returned and the record is kept so the delete can be retried.
4. The document row is deleted.
