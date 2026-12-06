import "server-only";

import { resolveAuthConfig } from "@/lib/auth-config";

/** Server start: refuse to run in production without a long AUTH_SECRET, then migrate the auth database. */
export async function startAuth(): Promise<void> {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  try {
    resolveAuthConfig();
    const { getAuthBundle } = await import("@/lib/auth");
    await getAuthBundle();
  } catch (error) {
    console.error(`[auth] startup failed: ${error instanceof Error ? error.message : "unknown error"}`);
    process.exit(1);
  }
}