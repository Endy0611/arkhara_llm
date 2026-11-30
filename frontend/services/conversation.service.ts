import "server-only";

import { apiFetch, apiRaw, apiStream } from "@/lib/api";
import type {
  AskQuestionBody,
  ChatMessage,
  Conversation,
  ConversationExport,
  ConversationList,
} from "@/types/conversation";

export function listConversations(page = 1, size = 20): Promise<ConversationList> {
  return apiFetch<ConversationList>(`/conversations?page=${page}&size=${size}`);
}

export function createConversation(title?: string): Promise<Conversation> {
  return apiFetch<Conversation>("/conversations", { method: "POST", json: title ? { title } : {} });
}

export function getConversation(id: string): Promise<Conversation> {
  return apiFetch<Conversation>(`/conversations/${encodeURIComponent(id)}`);
}

export function renameConversation(id: string, title: string): Promise<Conversation> {
  return apiFetch<Conversation>(`/conversations/${encodeURIComponent(id)}`, { method: "PATCH", json: { title } });
}

export function deleteConversation(id: string): Promise<void> {
  return apiFetch<void>(`/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function getMessages(id: string): Promise<ChatMessage[]> {
  const result = await apiFetch<{ items: ChatMessage[] }>(`/conversations/${encodeURIComponent(id)}/messages`);
  return result.items;
}

export function cancelGeneration(messageId: string): Promise<{ message_id: string; cancelled: boolean }> {
  return apiFetch(`/messages/${encodeURIComponent(messageId)}/cancel`, { method: "POST" });
}

/** SSE: used only by the chat route handler (documented exception, docs/decisions.md). */
export function openChatStream(conversationId: string, body: AskQuestionBody, signal: AbortSignal): Promise<Response> {
  return apiStream(`/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: "POST",
    json: body,
    signal,
  });
}

/** SSE: used only by the regenerate route handler. */
export function openRegenerateStream(messageId: string, signal: AbortSignal): Promise<Response> {
  return apiStream(`/messages/${encodeURIComponent(messageId)}/regenerate`, { method: "POST", signal });
}

/** Markdown export. The filename comes from Content-Disposition (RFC 5987 first, ASCII fallback second). */
export async function exportConversation(id: string): Promise<ConversationExport> {
  const response = await apiRaw(`/conversations/${encodeURIComponent(id)}/export`, { timeoutMs: 30_000 });
  const disposition = response.headers.get("content-disposition") ?? "";
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const plain = /filename="([^"]+)"/i.exec(disposition)?.[1];
  let filename = plain ?? "conversation.md";
  if (encoded) {
    try {
      filename = decodeURIComponent(encoded);
    } catch {
      // keep the ASCII fallback
    }
  }
  return { filename, content: await response.text() };
}