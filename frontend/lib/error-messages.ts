/** Maps backend error codes to readable messages. Safe to use on server and client. */

const OVERRIDES: Record<string, string> = {
  BACKEND_UNAVAILABLE: "The អក្ខរា backend is not reachable. Make sure the API server is running.",
  OLLAMA_UNAVAILABLE: "The local AI runtime (Ollama) is not reachable. Start Ollama and try again.",
  INTERNAL_ERROR: "Something went wrong on the server. Please try again.",
  CONFIGURATION_ERROR: "The frontend is not configured. Set API_BASE_URL and restart.",
  NOT_FOUND: "The requested item was not found.",
};

const DEFAULTS: Record<string, string> = {
  INVALID_FILE: "This file is not a valid PDF.",
  FILE_TOO_LARGE: "The file is too large.",
  DUPLICATE_DOCUMENT: "This document has already been uploaded.",
  DOCUMENT_PROCESSING_FAILED: "The document could not be processed.",
  DOCUMENT_NOT_FOUND: "Document not found. It may have been deleted.",
  DOCUMENT_BUSY: "The document is still being processed. Try again when it finishes.",
  CONVERSATION_NOT_FOUND: "Conversation not found. It may have been deleted.",
  MESSAGE_NOT_FOUND: "Message not found.",
  MESSAGE_BUSY: "An answer is still being generated.",
  NO_READY_DOCUMENTS: "No indexed documents yet. Upload a PDF and wait until it is Ready.",
  MODEL_NOT_FOUND: "The selected model is not installed in Ollama.",
  EMBEDDING_FAILED: "Creating embeddings failed. Check that the embedding model is installed.",
  RETRIEVAL_FAILED: "Searching your documents failed.",
  GENERATION_FAILED: "The local model failed to generate an answer.",
  INVALID_CONFIGURATION: "One or more settings are invalid.",
  VALIDATION_ERROR: "The request is invalid.",
  STORAGE_ERROR: "A local storage operation failed.",
  STREAM_INTERRUPTED: "The response stream ended unexpectedly.",
};

export const FALLBACK_MESSAGE = "Something went wrong. Please try again.";

export function readableMessage(code: string, backendMessage?: string | null): string {
  if (OVERRIDES[code]) return OVERRIDES[code];
  if (backendMessage && backendMessage.trim()) return backendMessage;
  return DEFAULTS[code] ?? FALLBACK_MESSAGE;
}
