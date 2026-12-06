import type { ActionErrorInfo, ActionResult } from "@/types/action";

/** Error thrown inside TanStack Query functions so components can read `code`. */
export class ActionError extends Error {
  constructor(public readonly info: ActionErrorInfo) {
    super(info.message);
    this.name = "ActionError";
  }

  get code(): string {
    return this.info.code;
  }
}

export function unwrap<T>(result: ActionResult<T>): T {
  if (!result.success) throw new ActionError(result.error);
  return result.data;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ActionError) return error.message;
  return "Something went wrong. Please try again.";
}

export const queryKeys = {
  systemStatus: ["system", "status"] as const,
  health: ["system", "health"] as const,
  models: ["system", "models"] as const,
  settings: ["system", "settings"] as const,
  tools: ["tools"] as const,
  documents: (query: object = {}) => ["documents", "list", query] as const,
  documentsAll: ["documents"] as const,
  document: (id: string) => ["documents", "detail", id] as const,
  chunks: (id: string, page: number) => ["documents", "chunks", id, page] as const,
  preview: (id: string) => ["documents", "preview", id] as const,
  conversations: (query: object = {}) => ["conversations", "list", query] as const,
  conversationsAll: ["conversations"] as const,
  conversation: (id: string) => ["conversations", "detail", id] as const,
  messages: (id: string) => ["conversations", "messages", id] as const,
  retrieval: (messageId: string) => ["retrieval", messageId] as const,
  botsAll: ["bots"] as const,
  botsList: ["bots", "list"] as const,
  bot: (id: string) => ["bots", "detail", id] as const,
  botEmbed: (id: string) => ["bots", "embed", id] as const,
  botStats: (id: string, days: number) => ["bots", "stats", id, days] as const,
  botConversations: (id: string, page: number) => ["bots", "conversations", id, page] as const,
  botMessages: (id: string, conversationId: string) => ["bots", "messages", id, conversationId] as const,
};
