import type { Bot } from "@/types/bot";
import type { DocumentInfo } from "@/types/document";

/** Valid v4 UUIDs: the actions validate ids with zod's uuid(). */
export const BOT_ID = "3f2b8a52-1c3d-4e5f-8a6b-7c8d9e0f1a2b";
export const DOC_A = "7c1d2e3f-4a5b-4c6d-9e7f-8a9b0c1d2e3f";
export const DOC_B = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
export const DOC_C = "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e";
export const KEY_ID = "5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a";

export function makeBot(overrides: Partial<Bot> = {}): Bot {
  return {
    id: BOT_ID,
    name: "Support assistant",
    slug: "support-assistant",
    description: "Answers questions about our handbook.",
    status: "DRAFT",
    system_prompt: null,
    chat_model: null,
    temperature: 0.4,
    top_k: 4,
    welcome_message: "Hi! Ask me anything about the handbook.",
    suggested_questions: ["How do I reset my password?"],
    language: "auto",
    show_sources: true,
    theme: { primary_color: "#2563eb", position: "bottom-right", title: "Ask the handbook", launcher_label: null },
    allowed_origins: [],
    document_ids: [],
    keys: [],
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-05T10:00:00Z",
    ...overrides,
  };
}

export function makeDoc(id: string, filename: string, status: DocumentInfo["status"] = "READY"): DocumentInfo {
  return {
    id,
    filename,
    file_size: 1024,
    checksum: id,
    status,
    error_message: null,
    page_count: 12,
    chunk_count: 30,
    embedding_model: "embeddinggemma",
    chunk_size: 600,
    chunk_overlap: 100,
    processing_duration_ms: 1000,
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
  };
}

export const ok = (data: unknown) => ({ success: true, data, error: null });
export const err = (code: string, message = "", details: unknown = null) => ({
  success: false,
  data: null,
  error: { code, message: message || code, details },
});