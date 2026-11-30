import "server-only";

import { apiFetch, apiRaw } from "@/lib/api";
import type {
  ChunkList,
  DocumentInfo,
  DocumentList,
  DocumentListQuery,
  DocumentPreview,
  ReprocessAllResult,
  ReprocessResult,
  UploadResult,
} from "@/types/document";

const UPLOAD_TIMEOUT_MS = 180_000;

export function listDocuments(query: DocumentListQuery = {}): Promise<DocumentList> {
  const params = new URLSearchParams();
  if (query.page) params.set("page", String(query.page));
  if (query.size) params.set("size", String(query.size));
  if (query.search) params.set("search", query.search);
  if (query.status) params.set("status", query.status);
  const qs = params.toString();
  return apiFetch<DocumentList>(`/documents${qs ? `?${qs}` : ""}`);
}

export function getDocument(id: string): Promise<DocumentInfo> {
  return apiFetch<DocumentInfo>(`/documents/${encodeURIComponent(id)}`);
}

export function getDocumentChunks(id: string, page: number, size: number): Promise<ChunkList> {
  return apiFetch<ChunkList>(`/documents/${encodeURIComponent(id)}/chunks?page=${page}&size=${size}`);
}

export function getDocumentPreview(id: string): Promise<DocumentPreview> {
  return apiFetch<DocumentPreview>(`/documents/${encodeURIComponent(id)}/preview`, { timeoutMs: 60_000 });
}

export function uploadDocuments(files: File[]): Promise<UploadResult> {
  const form = new FormData();
  for (const file of files) form.append("files", file, file.name);
  return apiFetch<UploadResult>("/documents/upload", { method: "POST", body: form, timeoutMs: UPLOAD_TIMEOUT_MS });
}

export function reprocessDocument(id: string): Promise<ReprocessResult> {
  return apiFetch<ReprocessResult>(`/documents/${encodeURIComponent(id)}/reprocess`, { method: "POST" });
}

export function deleteDocument(id: string): Promise<void> {
  return apiFetch<void>(`/documents/${encodeURIComponent(id)}`, { method: "DELETE", timeoutMs: 60_000 });
}

/** Adds the built-in sample PDF through the normal upload pipeline (409 DUPLICATE_DOCUMENT if it exists). */
export function addSampleDocument(): Promise<UploadResult> {
  return apiFetch<UploadResult>("/documents/sample", { method: "POST", timeoutMs: UPLOAD_TIMEOUT_MS });
}

export function reprocessAllDocuments(): Promise<ReprocessAllResult> {
  return apiFetch<ReprocessAllResult>("/documents/reprocess-all", { method: "POST", timeoutMs: 60_000 });
}

/** PNG of one PDF page. Used only by the page-image route handler (documented exception). */
export function openPageImage(id: string, page: number, chunkId?: string, zoom?: number): Promise<Response> {
  const params = new URLSearchParams();
  if (chunkId) params.set("chunk_id", chunkId);
  if (zoom) params.set("zoom", String(zoom));
  const qs = params.toString();
  return apiRaw(`/documents/${encodeURIComponent(id)}/pages/${page}/image${qs ? `?${qs}` : ""}`, { timeoutMs: 30_000 });
}