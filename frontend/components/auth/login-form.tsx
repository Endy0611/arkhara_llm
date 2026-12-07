"use client";

import { Loader2, LogIn } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { AUTH_LINK, AuthField, AuthLinks, FormAlert } from "@/components/auth/auth-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/auth-redirect";
import { useI18n } from "@/lib/i18n";

/** `registrationOpen` shows "No account? Create one" (hidden when ALLOW_REGISTRATION=false). */
export function LoginForm({ registrationOpen = false }: { registrationOpen?: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const { error: failed } = await authClient.signIn.email({
        email: String(form.get("email") ?? "").trim(),
        password: String(form.get("password") ?? ""),
      });
      if (failed) throw new Error("sign-in failed");
      router.replace(next);
      router.refresh();
    } catch {
      // One generic message for every failure: never hint whether the email exists.
      setError(t("auth.signIn.error"));
      setPending(false);
    }
  }

  return (
    <Card className="rounded-xl shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">{t("auth.signIn.title")}</CardTitle>
        <CardDescription>{t("auth.signIn.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <AuthField id="email" label={t("auth.email")} type="email" autoComplete="username" required disabled={pending} />
          <AuthField
            id="password"
            label={t("auth.password")}
            type="password"
            autoComplete="current-password"
            required
            disabled={pending}
          />
          <FormAlert message={error} />
          <Button type="submit" className="h-10 w-full rounded-lg" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : <LogIn aria-hidden />}
            {pending ? t("auth.signIn.pending") : t("auth.signIn.submit")}
          </Button>
          <AuthLinks>
            <Link href="/forgot-password" className={AUTH_LINK}>
              {t("auth.signIn.forgot")}
            </Link>
            {registrationOpen ? (
              <span>
                {t("auth.signIn.noAccount")}{" "}
                <Link href="/register" className={AUTH_LINK}>
                  {t("auth.signIn.create")}
                </Link>
              </span>
            ) : null}
          </AuthLinks>
        </form>
      </CardContent>
    </Card>
  );
}