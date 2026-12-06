import type { ChatMessage } from "@/types/conversation";

/** Mirrors docs/rag-studio.md section 4 (admin API). */

export type BotStatus = "DRAFT" | "PUBLISHED" | "DISABLED";
export type BotLanguage = "auto" | "en" | "km";
export type BotPosition = "bottom-right" | "bottom-left";
/** What a publish attempt can be missing (BOT_NOT_READY details.missing). */
export type BotMissing = "documents" | "keys" | "origins";

export interface BotTheme {
  /** `#rrggbb` */
  primary_color: string;
  position: BotPosition;
  title: string;
  launcher_label: string | null;
}

export interface BotKey {
  id: string;
  /** First 12 characters of the key. The full key is only returned once, when created. */
  prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

/** The editable fields. PUT /bots/{id} takes all of them. */
export interface BotForm {
  name: string;
  description: string;
  /** null = use the default bot prompt. */
  system_prompt: string | null;
  /** null = use the global chat model setting. */
  chat_model: string | null;
  temperature: number;
  top_k: number;
  welcome_message: string;
  suggested_questions: string[];
  language: BotLanguage;
  show_sources: boolean;
  theme: BotTheme;
}

export interface Bot extends BotForm {
  id: string;
  slug: string;
  status: BotStatus;
  allowed_origins: string[];
  document_ids: string[];
  keys: BotKey[];
  created_at: string;
  updated_at: string;
}

export interface BotSummary {
  id: string;
  name: string;
  slug: string;
  status: BotStatus;
  document_count: number;
  conversation_count: number;
  updated_at: string;
}

export interface BotList {
  items: BotSummary[];
  total: number;
}

export interface CreateBotBody {
  name: string;
  description?: string;
}

/** Returned once from POST /bots/{id}/keys. Keep `key` in component state only; never store it. */
export interface CreatedKey {
  id: string;
  key: string;
  prefix: string;
  created_at: string;
}

export interface EmbedInfo {
  public_base_url: string | null;
  widget_url: string | null;
  /** Contains the literal `YOUR_BOT_KEY`. Null when PUBLIC_BASE_URL is not configured. */
  snippet_template: string | null;
}

export interface BotStats {
  days: number;
  conversations: number;
  messages: number;
  /** Answers with zero sources (the bot found nothing). */
  unanswered: number;
  daily: { date: string; messages: number }[];
}

export interface BotConversation {
  id: string;
  /** Short non-reversible label, never the raw visitor id. */
  visitor_label: string;
  message_count: number;
  last_message_at: string | null;
  unanswered: boolean;
}

export interface BotConversationList {
  items: BotConversation[];
  total: number;
  page: number;
  size: number;
}

export type BotConversationMessage = ChatMessage;

export interface PlaygroundBody {
  question: string;
  conversation_id?: string;
}