export type MessageRole = "USER" | "ASSISTANT";
export type MessageStatus = "COMPLETE" | "GENERATING" | "FAILED" | "CANCELLED";
export type DocumentScope = "all" | "selected";

export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ConversationList {
  items: Conversation[];
  total: number;
  page: number;
  size: number;
}

/** Backend-provided source. cosine_distance is raw ChromaDB distance: lower = closer. */
export interface MessageSource {
  label: number;
  rank: number;
  document_id: string;
  document_name: string;
  chunk_id: string;
  page_number: number;
  cosine_distance: number;
  cited: boolean;
  /** How hybrid search found it. null for answers stored before hybrid search. */
  match_type?: MatchType | null;
}

export type MatchType = "vector" | "keyword" | "both";

/** A tool the model called while answering. `internet` = it reached the network. */
export interface ToolCall {
  id: string;
  name: string;
  source: string;
  internet: boolean;
  arguments: string;
  status: "running" | "done" | "error";
  summary: string | null;
  duration_ms: number | null;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  model_name: string | null;
  error_code: string | null;
  parent_message_id: string | null;
  document_scope: DocumentScope | null;
  document_ids: string[];
  sources: MessageSource[];
  tool_calls?: ToolCall[];
  created_at: string;
  updated_at: string;
}

export interface AskQuestionBody {
  question: string;
  document_scope: DocumentScope;
  document_ids: string[];
  top_k?: number;
}

export interface RetrievedChunk {
  rank: number;
  label: number;
  chunk_id: string;
  document_id: string;
  document_name: string;
  page_number: number;
  cosine_distance: number;
  content: string;
  embedding_model: string | null;
  cited: boolean;
  match_type?: MatchType | null;
}

export interface RetrievalInfo {
  message_id: string;
  question: string;
  embedding_model: string | null;
  top_k: number | null;
  retrieved_count: number;
  retrieval_duration_ms: number | null;
  similarity_metric: "cosine";
  distance_note: string;
  document_scope: DocumentScope | null;
  document_ids: string[];
  chunks: RetrievedChunk[];
}

export type StreamEvent =
  | {
      event: "metadata";
      data: {
        message_id: string;
        user_message_id: string;
        conversation_id: string;
        retrieval_count: number;
        model: string;
        tools_enabled?: boolean;
        internet_tools_enabled?: boolean;
        tools_notice?: string | null;
      };
    }
  | { event: "token"; data: { content: string } }
  | { event: "tool"; data: ToolCall }
  | { event: "sources"; data: { items: MessageSource[] } }
  | { event: "done"; data: { status: "COMPLETE"; content: string; invalid_citations: number[] } }
  | { event: "error"; data: { code: string; message: string } }
  | { event: "cancelled"; data: { status: "CANCELLED"; content: string } };

export interface ConversationExport {
  filename: string;
  content: string;
}