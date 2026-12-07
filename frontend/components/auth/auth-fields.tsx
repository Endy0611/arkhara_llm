"use client";

import type { ComponentProps, ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { passwordStrength } from "@/lib/auth-password";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function AuthField({ id, label, hint, ...props }: { id: string; label: string; hint?: string } & ComponentProps<"input">) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} aria-describedby={hint ? `${id}-hint` : undefined} className="h-10 rounded-lg" {...props} />
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const BAR = ["bg-destructive", "bg-destructive", "bg-highlight", "bg-primary", "bg-primary"];

export function StrengthMeter({ password }: { password: string }) {
  const { t } = useI18n();
  const score = passwordStrength(password);
  if (!password) return null;
  return (
    <div className="space-y-1" aria-live="polite">
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3, 4].map((step) => (
          <span key={step} className={cn("h-1 flex-1 rounded-full bg-muted transition-colors", step <= score && BAR[score])} />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t("auth.strength", { level: t(`auth.strength.${score}` as MessageKey) })}</p>
    </div>
  );
}

export function FormAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  );
}
/** A neutral, non-error outcome (for example "If an account exists, we sent a link"). */
export function FormNotice({ message }: { message: string | null }) {
  return (
    <p role="status" className={cn("rounded-lg border bg-muted/40 px-3 py-2 text-sm", !message && "sr-only")}>
      {message}
    </p>
  );
}

/** A small text link under an auth form ("Forgot password?", "No account? Create one"). */
export function AuthLinks({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-1 text-sm text-muted-foreground">{children}</div>;
}

export const AUTH_LINK = "font-medium text-primary underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none";