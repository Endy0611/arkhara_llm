import "server-only";

import { ApiError } from "@/lib/api";
import { readableMessage } from "@/lib/error-messages";

/** 401 for route handlers called without a valid owner session (see lib/auth-guard.ts). */
export function unauthorized(): Response {
  return jsonError("UNAUTHORIZED", null, 401);
}

export function jsonError(code: string, message: string | null, status: number, details: unknown = null): Response {
  return Response.json({ error: { code, message: readableMessage(code, message), details } }, { status });
}

/** Pass the upstream SSE body through untouched (spec 0.3 exception 1). */
export function proxySse(upstream: Response): Response {
  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export function proxyError(error: unknown): Response {
  if (error instanceof ApiError) return jsonError(error.code, error.message, error.status, error.details);
  if ((error as { name?: string } | null)?.name === "AbortError") return new Response(null, { status: 499 });
  return jsonError("INTERNAL_ERROR", null, 500);
}
