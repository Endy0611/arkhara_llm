import "server-only";

import { apiFetch } from "@/lib/api";
import type { RetrievalInfo } from "@/types/conversation";

export function getRetrieval(messageId: string): Promise<RetrievalInfo> {
  return apiFetch<RetrievalInfo>(`/messages/${encodeURIComponent(messageId)}/retrieval`);
}
