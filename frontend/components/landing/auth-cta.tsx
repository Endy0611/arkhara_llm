"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Public answer of `GET /api/auth/state` (owned by the authentication feature). */
export interface AuthState {
  signedIn: boolean;
  registrationOpen: boolean;
  emailEnabled: boolean;
}

export const AUTH_STATE_URL = "/api/auth/state";

export function parseAuthState(input: unknown): AuthState | null {
  if (typeof input !== "object" || input === null) return null;
  const { signedIn, registrationOpen, emailEnabled } = input as Record<string, unknown>;
  if (typeof signedIn !== "boolean" || typeof registrationOpen !== "boolean" || typeof emailEnabled !== "boolean") return null;
  return { signedIn, registrationOpen, emailEnabled };
}

/**
 * Where a button goes: Open dashboard when signed in; the hero buttons (`register`) offer Create account while
 * registration is open; otherwise Sign in. While loading or after any failure it offers Sign in.
 */
export function ctaTarget(state: AuthState | null, register = false): { href: string; label: MessageKey } {
  if (state?.signedIn) return { href: "/dashboard", label: "landing.cta.dashboard" };
  if (register && state?.registrationOpen) return { href: "/register", label: "landing.cta.register" };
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

export function AuthCta({
  size = "sm",
  arrow = false,
  register = false,
  start = false,
  pill,
  className,
}: {
  size?: "sm" | "lg";
  arrow?: boolean;
  register?: boolean;
  /** Label it Get started (same target) unless signed in. */
  start?: boolean;
  /** Landing pill look: blue gradient (`primary`) or white (`light`), magnetic, arrow in a circle. */
  pill?: "primary" | "light";
  className?: string;
}) {
  const { t } = useI18n();
  const state = useAuthState();
  const target = ctaTarget(state, register);
  const href = target.href;
  const label: MessageKey = start && !state?.signedIn ? "landing.cta.start" : target.label;
  if (pill) {
    return (
      <Link
        href={href}
        prefetch={false}
        data-testid="auth-cta"
        data-magnetic={size === "lg" ? "" : undefined}
        className={cn("l-btn", `l-btn-${pill}`, size === "sm" && "l-btn-sm", className)}
      >
        {t(label)}
        {arrow ? (
          <span className="l-btn-arrow" aria-hidden>
            <ArrowRight />
          </span>
        ) : null}
      </Link>
    );
  }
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