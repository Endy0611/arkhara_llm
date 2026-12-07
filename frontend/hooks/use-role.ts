"use client";

import { authClient } from "@/lib/auth-client";

export type Role = "admin" | "user";

/** The signed-in user's role, or null while the session loads. A UI hint only: the server checks every action. */
export function useRole(): Role | null {
  const session = authClient.useSession();
  if (session.isPending && !session.data) return null;
  return session.data?.user.role === "admin" ? "admin" : "user";
}