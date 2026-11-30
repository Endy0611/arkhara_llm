export type DocumentStatus = "PROCESSING" | "READY" | "FAILED";

export interface DocumentInfo {
  id: string;
  filename: string;
  file_size: number;
  checksum: string;
  status: DocumentStatus;
  error_message: string | null;
  page_count: number | null;
  chunk_count: number;
  embedding_model: string;
  chunk_size: number;
  chunk_overlap: number;
  processing_duration_ms: number | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentCounts {
  total: number;
  ready: number;
  processing: number;
  failed: number;
  /** READY documents indexed with a different embedding model than the configured one. */
  outdated: number;
}

export interface DocumentList {
  items: DocumentInfo[];
  total: number;
  page: number;
  size: number;
  counts: DocumentCounts;
}

export interface DocumentListQuery {
  page?: number;
  size?: number;
  search?: string;
  status?: DocumentStatus;
}

export interface UploadItem {
  filename: string;
  id: string | null;
  status: "PROCESSING" | "REJECTED";
  message: string;
  error_code: string | null;
}

export interface UploadResult {
  items: UploadItem[];
  accepted: number;
  rejected: number;
}

export interface ChunkInfo {
  id: string;
  page_number: number;
  chunk_index: number;
  content: string;
  token_count: number;
  token_count_estimated: true;
  character_count: number;
}

export interface ChunkList {
  items: ChunkInfo[];
  total: number;
  page: number;
  size: number;
}

export interface DocumentPreview {
  document_id: string;
  page_count: number;
  pages: { page_number: number; text: string }[];
  truncated: boolean;
}

export interface ReprocessResult {
  id: string;
  status: DocumentStatus;
  message: string;
}

export interface ReprocessAllResult {
  queued: number;
  skipped: number;
}