"use client";

import { Loader2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { AuthField, FormAlert, StrengthMeter } from "@/components/auth/auth-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { authClient } from "@/lib/auth-client";
import { checkPassword } from "@/lib/auth-password";
import { DEFAULT_AFTER_LOGIN } from "@/lib/auth-redirect";
import { useI18n, type MessageKey } from "@/lib/i18n";

export function SetupForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const problem = checkPassword(password, String(form.get("confirm") ?? ""));
    if (problem) {
      setError(t(`auth.password.${problem}` as MessageKey));
      return;
    }
    setPending(true);
    setError(null);
    const { error: failed } = await authClient
      .signUp.email({ email: String(form.get("email") ?? "").trim(), password, name: "Owner" })
      .catch(() => ({ error: { status: 0 } }));
    if (!failed) {
      router.replace(DEFAULT_AFTER_LOGIN);
      router.refresh();
      return;
    }
    setClosed(failed.status === 403);
    setError(t(failed.status === 403 ? "auth.setup.closed" : "auth.setup.error"));
    setPending(false);
  }

  return (
    <Card className="rounded-xl shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">{t("auth.setup.title")}</CardTitle>
        <CardDescription>{t("auth.setup.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <AuthField id="email" label={t("auth.email")} type="email" autoComplete="username" required disabled={pending} />
          <AuthField
            id="password"
            label={t("auth.password")}
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
            disabled={pending}
            hint={t("auth.password.hint")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <StrengthMeter password={password} />
          <AuthField
            id="confirm"
            label={t("auth.setup.confirm")}
            type="password"
            autoComplete="new-password"
            required
            disabled={pending}
          />
          <FormAlert message={error} />
          {closed ? (
            <Button asChild variant="outline" className="h-10 w-full rounded-lg">
              <Link href="/login">{t("auth.signIn.title")}</Link>
            </Button>
          ) : (
            <Button type="submit" className="h-10 w-full rounded-lg" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : <ShieldCheck aria-hidden />}
              {pending ? t("auth.setup.pending") : t("auth.setup.submit")}
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  );
}