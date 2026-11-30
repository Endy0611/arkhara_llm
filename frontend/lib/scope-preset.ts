import type { DocumentScope } from "@/types/conversation";

/**
 * "Chat with this document": the document page stores the scope for the new conversation here and the
 * chat page reads it once. sessionStorage is only a per-tab convenience; the chat works without it.
 */
export interface ScopePreset {
  scope: DocumentScope;
  ids: string[];
}

const key = (conversationId: string) => `akkhara-scope:${conversationId}`;

export function storeScopePreset(conversationId: string, preset: ScopePreset): void {
  try {
    window.sessionStorage.setItem(key(conversationId), JSON.stringify(preset));
  } catch {
    // storage blocked: the chat simply opens with the default scope
  }
}

export function readScopePreset(conversationId: string): ScopePreset | null {
  try {
    const raw = window.sessionStorage.getItem(key(conversationId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ScopePreset>;
    if ((parsed.scope !== "all" && parsed.scope !== "selected") || !Array.isArray(parsed.ids)) return null;
    return { scope: parsed.scope, ids: parsed.ids.filter((id): id is string => typeof id === "string") };
  } catch {
    return null;
  }
}