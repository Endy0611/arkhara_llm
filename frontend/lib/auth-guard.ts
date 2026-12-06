import "server-only";

import { headers } from "next/headers";

import { sessionFromHeaders, type OwnerSession } from "@/lib/auth";

/**
 * Authorization check for every server action (through `run()` in lib/action-result.ts) and every route handler
 * under app/api (except /api/auth/*). proxy.ts alone is not enough: server actions are plain POST endpoints.
 * Returns the owner session, or null when the request is not signed in.
 */
export async function requireOwner(): Promise<OwnerSession | null> {
  try {
    return await sessionFromHeaders(await headers());
  } catch {
    return null;
  }
}