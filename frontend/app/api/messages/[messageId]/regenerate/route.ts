import { requireOwner } from "@/lib/auth-guard";
import { jsonError, proxyError, proxySse, unauthorized } from "@/lib/stream-proxy";
import { uuidSchema } from "@/lib/validation";
import { openRegenerateStream } from "@/services/conversation.service";

/** SSE proxy for regenerate (same documented exception as the chat stream). */
export async function POST(request: Request, ctx: RouteContext<"/api/messages/[messageId]/regenerate">) {
  if (!(await requireOwner())) return unauthorized();
  const { messageId } = await ctx.params;
  if (!uuidSchema.safeParse(messageId).success) return jsonError("MESSAGE_NOT_FOUND", null, 404);
  try {
    return proxySse(await openRegenerateStream(messageId, request.signal));
  } catch (error) {
    return proxyError(error);
  }
}
