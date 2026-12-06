import { requireOwner } from "@/lib/auth-guard";
import { jsonError, proxyError, proxySse, unauthorized } from "@/lib/stream-proxy";
import { askQuestionSchema, uuidSchema, zodFieldErrors } from "@/lib/validation";
import { openChatStream } from "@/services/conversation.service";

/**
 * SSE proxy for chat (documented exception: server actions cannot stream or be aborted).
 * The browser's abort propagates through request.signal to the FastAPI request.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/chat/[conversationId]/stream">) {
  if (!(await requireOwner())) return unauthorized();
  const { conversationId } = await ctx.params;
  if (!uuidSchema.safeParse(conversationId).success) return jsonError("CONVERSATION_NOT_FOUND", null, 404);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("VALIDATION_ERROR", "The request body must be JSON.", 422);
  }
  const parsed = askQuestionSchema.safeParse(body);
  if (!parsed.success) {
    const fields = zodFieldErrors(parsed.error);
    return jsonError("VALIDATION_ERROR", fields[0]?.message ?? null, 422, fields);
  }
  try {
    return proxySse(await openChatStream(conversationId, parsed.data, request.signal));
  } catch (error) {
    return proxyError(error);
  }
}
