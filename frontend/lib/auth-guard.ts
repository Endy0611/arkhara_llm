import "server-only";

import { headers } from "next/headers";

import { sessionFromHeaders, type UserSession } from "@/lib/auth";

/**
 * Authorization check for every server action (through `run()` in lib/action-result.ts), every route handler
 * under app/api (except /api/auth/*) and every backend call (lib/api.ts sends the identity headers).
 * proxy.ts alone is not enough: server actions are plain POST endpoints.
 * Returns the signed-in user (id, email, role), or null when the request is not signed in.
 */
export async function requireOwner(): Promise<UserSession | null> {
  try {
    return await sessionFromHeaders(await headers());
  } catch {
    return null;
  }
}