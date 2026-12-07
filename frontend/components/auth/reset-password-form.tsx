"use client";

import { KeyRound, Loader2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { AUTH_LINK, AuthField, AuthLinks, FormAlert, FormNotice, StrengthMeter } from "@/components/auth/auth-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { authClient } from "@/lib/auth-client";
import { checkPassword } from "@/lib/auth-password";
import { useI18n, type MessageKey } from "@/lib/i18n";

/** /reset-password?token=... (the emailed link). Sets the new password; the server signs out every other session. */
export function ResetPasswordForm() {
  const { t } = useI18n();
  const params = useSearchParams();
  const token = params.get("error") ? null : params.get("token");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(token ? null : t("auth.reset.invalid"));
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const problem = checkPassword(password, String(new FormData(event.currentTarget).get("confirm") ?? ""));
    if (problem) {
      setError(t(`auth.password.${problem}` as MessageKey));
      return;
    }
    setPending(true);
    setError(null);
    const { error: failed } = await authClient
      .resetPassword({ newPassword: password, token })
      .catch(() => ({ error: { status: 0 } }));
    setPending(false);
    if (failed) setError(t("auth.reset.invalid"));
    else setDone(true);
  }

  return (
    <Card className="rounded-xl shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">{t("auth.reset.title")}</CardTitle>
        <CardDescription>{t("auth.reset.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent>
        {done ? (
          <div className="space-y-4">
            <FormNotice message={t("auth.reset.done")} />
            <Button asChild className="h-10 w-full rounded-lg">
              <Link href="/login">{t("auth.signIn.title")}</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <AuthField
              id="password"
              label={t("auth.account.new")}
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
              disabled={pending || !token}
              hint={t("auth.password.hint")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <StrengthMeter password={password} />
            <AuthField
              id="confirm"
              label={t("auth.account.confirm")}
              type="password"
              autoComplete="new-password"
              required
              disabled={pending || !token}
            />
            <FormAlert message={error} />
            <Button type="submit" className="h-10 w-full rounded-lg" disabled={pending || !token}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
              {pending ? t("auth.reset.pending") : t("auth.reset.submit")}
            </Button>
            <AuthLinks>
              <Link href="/forgot-password" className={AUTH_LINK}>
                {t("auth.reset.request")}
              </Link>
            </AuthLinks>
          </form>
        )}
      </CardContent>
    </Card>
  );
}