"use server";

import { fail, run } from "@/lib/action-result";
import { uuidSchema } from "@/lib/validation";
import * as retrievalService from "@/services/retrieval.service";
import type { ActionResult } from "@/types/action";
import type { RetrievalInfo } from "@/types/conversation";

export async function getRetrievalAction(messageId: string): Promise<ActionResult<RetrievalInfo>> {
  const parsed = uuidSchema.safeParse(messageId);
  if (!parsed.success) return fail("MESSAGE_NOT_FOUND");
  return run(() => retrievalService.getRetrieval(parsed.data));
}
