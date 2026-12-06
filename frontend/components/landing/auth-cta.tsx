"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Public answer of `GET /api/auth/state` (owned by the authentication feature). */
export interface AuthState {
  ownerExists: boolean;
  signedIn: boolean;
}

export const AUTH_STATE_URL = "/api/auth/state";

export function parseAuthState(input: unknown): AuthState | null {
  if (typeof input !== "object" || input === null) return null;
  const { ownerExists, signedIn } = input as Record<string, unknown>;
  if (typeof ownerExists !== "boolean" || typeof signedIn !== "boolean") return null;
  return { ownerExists, signedIn };
}

/** Where the main button goes. While loading or after any failure it offers Sign in. */
export function ctaTarget(state: AuthState | null): { href: string; label: MessageKey } {
  if (state?.signedIn) return { href: "/dashboard", label: "landing.cta.dashboard" };
  if (state && !state.ownerExists) return { href: "/setup", label: "landing.cta.setup" };
  return { href: "/login", label: "landing.cta.signin" };
}

const AuthStateContext = createContext<AuthState | null>(null);

/** Fetches the sign-in state once for every call-to-action on the page. */
export function AuthStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(AUTH_STATE_URL, { signal: controller.signal, cache: "no-store", credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: unknown) => setState(parseAuthState(body)))
      .catch(() => {
        // Not available yet, offline or aborted: keep the Sign in default.
      });
    return () => controller.abort();
  }, []);
  return <AuthStateContext.Provider value={state}>{children}</AuthStateContext.Provider>;
}

export function useAuthState(): AuthState | null {
  return useContext(AuthStateContext);
}

export function AuthCta({ size = "sm", arrow = false, className }: { size?: "sm" | "lg"; arrow?: boolean; className?: string }) {
  const { t } = useI18n();
  const { href, label } = ctaTarget(useAuthState());
  return (
    <Button
      asChild
      className={cn(size === "lg" ? "h-11 rounded-xl px-5 text-[0.95rem]" : "h-8 rounded-lg px-3", className)}
    >
      <Link href={href} prefetch={false} data-testid="auth-cta">
        {t(label)}
        {arrow ? <ArrowRight aria-hidden /> : null}
      </Link>
    </Button>
  );
}