import "server-only";

import { requireOwner } from "@/lib/auth-guard";

/** Base fetch for FastAPI. Server-only: the browser never calls the backend (RL-10). */

export const DEFAULT_TIMEOUT_MS = 10_000;

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly details: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function getApiBaseUrl(): string {
  const value = process.env.API_BASE_URL;
  if (!value) {
    throw new ApiError("CONFIGURATION_ERROR", "API_BASE_URL is not configured.", 500);
  }
  return value.replace(/\/+$/, "");
}

interface ApiFetchInit extends Omit<RequestInit, "body"> {
  json?: unknown;
  body?: BodyInit;
  timeoutMs?: number;
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const payload = (await response.json()) as { error?: { code?: string; message?: string; details?: unknown } };
    if (payload?.error?.code) {
      return new ApiError(payload.error.code, payload.error.message ?? "", response.status, payload.error.details ?? null);
    }
  } catch {
    // fall through
  }
  return new ApiError("INTERNAL_ERROR", "Unexpected response from the backend.", response.status);
}

async function send(path: string, init: ApiFetchInit, signal: AbortSignal): Promise<Response> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- timeoutMs is not a fetch option
  const { json, timeoutMs, headers, ...rest } = init;
  const finalHeaders = new Headers(headers);
  let body = init.body;
  if (json !== undefined) {
    finalHeaders.set("Content-Type", "application/json");
    body = JSON.stringify(json);
  }
  finalHeaders.set("Accept", finalHeaders.get("Accept") ?? "application/json");
  // Shared secret the backend requires when INTERNAL_API_TOKEN is set (decision D-31). Server-only, never logged.
  const internalToken = process.env.INTERNAL_API_TOKEN?.trim();
  if (internalToken) finalHeaders.set("X-Internal-Token", internalToken);
  // Who is asking (docs/multi-user.md): taken from the server-side session, never from the browser. No session, no call.
  const identity = await requireOwner();
  if (!identity) throw new ApiError("UNAUTHORIZED", "Sign in to continue.", 401);
  finalHeaders.set("X-User-Id", identity.userId);
  finalHeaders.set("X-User-Role", identity.role);
  try {
    return await fetch(`${getApiBaseUrl()}${path}`, { ...rest, headers: finalHeaders, body, signal, cache: "no-store" });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // Compare by name: the DOMException class can differ between runtimes/realms.
    const timedOut = (error as { name?: string } | null)?.name === "TimeoutError";
    throw new ApiError(
      "BACKEND_UNAVAILABLE",
      timedOut ? "The backend did not respond in time." : "The backend is not reachable.",
      503,
    );
  }
}

export async function apiFetch<T>(path: string, init: ApiFetchInit = {}): Promise<T> {
  const response = await send(path, init, AbortSignal.timeout(init.timeoutMs ?? DEFAULT_TIMEOUT_MS));
  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError("INTERNAL_ERROR", "Unexpected response from the backend.", response.status);
  }
}

/** Binary or text download (page images, backup zip, Markdown export). The caller reads the body. */
export async function apiRaw(path: string, init: ApiFetchInit = {}): Promise<Response> {
  const response = await send(path, { ...init, headers: { Accept: "*/*" } }, AbortSignal.timeout(init.timeoutMs ?? DEFAULT_TIMEOUT_MS));
  if (!response.ok) throw await toApiError(response);
  return response;
}

/** Opens a streaming response (SSE). No timeout: the caller's signal controls cancellation. */
export async function apiStream(path: string, init: ApiFetchInit & { signal: AbortSignal }): Promise<Response> {
  const response = await send(path, { ...init, headers: { Accept: "text/event-stream" } }, init.signal);
  if (!response.ok) throw await toApiError(response);
  return response;
}
