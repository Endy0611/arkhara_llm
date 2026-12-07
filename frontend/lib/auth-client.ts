"use client";

import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/** Browser client for the Better Auth endpoints under /api/auth (same origin; cookies are httpOnly). */
export const authClient = createAuthClient({
  plugins: [inferAdditionalFields({ user: { role: { type: "string", required: false, input: false } } })],
});