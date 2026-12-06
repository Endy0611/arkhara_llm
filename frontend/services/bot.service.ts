import "server-only";

import { apiFetch, apiStream } from "@/lib/api";
import type {
  Bot,
  BotConversationList,
  BotConversationMessage,
  BotForm,
  BotList,
  BotStats,
  BotStatus,
  CreateBotBody,
  CreatedKey,
  EmbedInfo,
  PlaygroundBody,
} from "@/types/bot";

const enc = encodeURIComponent;

export function listBots(): Promise<BotList> {
  return apiFetch<BotList>("/bots");
}

export function createBot(body: CreateBotBody): Promise<Bot> {
  return apiFetch<Bot>("/bots", { method: "POST", json: body });
}

export function getBot(id: string): Promise<Bot> {
  return apiFetch<Bot>(`/bots/${enc(id)}`);
}

export function updateBot(id: string, body: BotForm): Promise<Bot> {
  return apiFetch<Bot>(`/bots/${enc(id)}`, { method: "PUT", json: body });
}

export function setBotDocuments(id: string, documentIds: string[]): Promise<Bot> {
  return apiFetch<Bot>(`/bots/${enc(id)}/documents`, { method: "PUT", json: { document_ids: documentIds } });
}

export function setBotOrigins(id: string, origins: string[]): Promise<Bot> {
  return apiFetch<Bot>(`/bots/${enc(id)}/origins`, { method: "PUT", json: { origins } });
}

export function setBotStatus(id: string, status: BotStatus): Promise<Bot> {
  return apiFetch<Bot>(`/bots/${enc(id)}/status`, { method: "POST", json: { status } });
}

export function createBotKey(id: string): Promise<CreatedKey> {
  return apiFetch<CreatedKey>(`/bots/${enc(id)}/keys`, { method: "POST" });
}

export function revokeBotKey(id: string, keyId: string): Promise<void> {
  return apiFetch<void>(`/bots/${enc(id)}/keys/${enc(keyId)}`, { method: "DELETE" });
}

export function deleteBot(id: string): Promise<void> {
  return apiFetch<void>(`/bots/${enc(id)}`, { method: "DELETE" });
}

export function getBotEmbed(id: string): Promise<EmbedInfo> {
  return apiFetch<EmbedInfo>(`/bots/${enc(id)}/embed`);
}

export function getBotStats(id: string, days: number): Promise<BotStats> {
  return apiFetch<BotStats>(`/bots/${enc(id)}/stats?days=${days}`);
}

export function listBotConversations(id: string, page = 1, size = 20): Promise<BotConversationList> {
  return apiFetch<BotConversationList>(`/bots/${enc(id)}/conversations?page=${page}&size=${size}`);
}

export async function getBotConversationMessages(id: string, conversationId: string): Promise<BotConversationMessage[]> {
  const result = await apiFetch<{ items: BotConversationMessage[] }>(
    `/bots/${enc(id)}/conversations/${enc(conversationId)}/messages`,
  );
  return result.items;
}

/** SSE: used only by the playground route handler (documented exception, like personal chat). */
export function openPlaygroundStream(id: string, body: PlaygroundBody, signal: AbortSignal): Promise<Response> {
  return apiStream(`/bots/${enc(id)}/playground/messages`, { method: "POST", json: body, signal });
}