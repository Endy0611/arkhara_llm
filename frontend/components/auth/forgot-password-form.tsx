"use client";

import { Loader2, Mail } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { AUTH_LINK, AuthField, AuthLinks, FormAlert, FormNotice } from "@/components/auth/auth-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { authClient } from "@/lib/auth-client";
import { useI18n } from "@/lib/i18n";

/**
 * /forgot-password. Every outcome shows the same neutral message, so the page never tells whether an account
 * exists. `available` is false in production without SMTP: then nothing can be sent and the page says so.
 */
export function ForgotPasswordForm({ available }: { available: boolean }) {
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    await authClient
      .requestPasswordReset({ email: String(form.get("email") ?? "").trim(), redirectTo: "/reset-password" })
      .catch(() => undefined);
    setSent(true);
    setPending(false);
  }

  return (
    <Card className="rounded-xl shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">{t("auth.forgot.title")}</CardTitle>
        <CardDescription>{t("auth.forgot.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent>
        {available ? (
          <form onSubmit={onSubmit} className="space-y-4">
            <AuthField id="email" label={t("auth.email")} type="email" autoComplete="username" required disabled={pending} />
            <FormNotice message={sent ? t("auth.forgot.sent") : null} />
            <Button type="submit" className="h-10 w-full rounded-lg" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Mail aria-hidden />}
              {pending ? t("auth.forgot.pending") : t("auth.forgot.submit")}
            </Button>
          </form>
        ) : (
          <FormAlert message={t("auth.forgot.unavailable")} />
        )}
        <AuthLinks>
          <Link href="/login" className={AUTH_LINK}>
            {t("auth.forgot.back")}
          </Link>
        </AuthLinks>
      </CardContent>
    </Card>
  );
}