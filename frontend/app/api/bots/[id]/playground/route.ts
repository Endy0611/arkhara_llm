import { checkPlaygroundRequest } from "@/lib/playground";
import { requireOwner } from "@/lib/auth-guard";
import { jsonError, proxyError, proxySse, unauthorized } from "@/lib/stream-proxy";
import { openPlaygroundStream } from "@/services/bot.service";

/**
 * SSE proxy for the Studio playground (documented exception, like personal chat: server actions cannot
 * stream or be aborted). Input is validated here, the backend SSE body passes through untouched, and the
 * browser's abort propagates through request.signal to the FastAPI request. The backend URL stays server-only.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/bots/[id]/playground">) {
  if (!(await requireOwner())) return unauthorized();
  const { id } = await ctx.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("VALIDATION_ERROR", "The request body must be JSON.", 422);
  }
  const check = checkPlaygroundRequest(id, body);
  if (!check.ok) return jsonError(check.code, check.message, check.status, check.details);
  try {
    return proxySse(await openPlaygroundStream(check.botId, check.body, request.signal));
  } catch (error) {
    return proxyError(error);
  }
}