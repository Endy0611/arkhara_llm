"use client";

import type { ComponentProps } from "react";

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