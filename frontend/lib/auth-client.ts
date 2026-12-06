"use client";

import { createAuthClient } from "better-auth/react";

/** Browser client for the Better Auth endpoints under /api/auth (same origin; cookies are httpOnly). */
export const authClient = createAuthClient();