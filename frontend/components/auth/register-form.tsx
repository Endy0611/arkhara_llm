"use client";

import { Loader2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { AUTH_LINK, AuthField, AuthLinks, FormAlert, FormNotice, StrengthMeter } from "@/components/auth/auth-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { authClient } from "@/lib/auth-client";
import { checkPassword } from "@/lib/auth-password";
import { DEFAULT_AFTER_LOGIN } from "@/lib/auth-redirect";
import { useI18n, type MessageKey } from "@/lib/i18n";

/** /register: name, email, password + confirmation. The first account becomes the admin (decided on the server). */
export function RegisterForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
    const { data, error: failed } = await authClient.signUp
      .email({ name: String(form.get("name") ?? "").trim(), email: String(form.get("email") ?? "").trim(), password })
      .catch(() => ({ data: null, error: { status: 0 } }));
    if (!failed) {
      if (data && "token" in data && !data.token) {
        // Email verification is required: no session until the address is confirmed.
        setNotice(t("auth.register.verify"));
        setPending(false);
        return;
      }
      router.replace(DEFAULT_AFTER_LOGIN);
      router.refresh();
      return;
    }
    setError(t(failed.status === 403 ? "auth.register.closed" : "auth.register.error"));
    setPending(false);
  }

  return (
    <Card className="rounded-xl shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">{t("auth.register.title")}</CardTitle>
        <CardDescription>{t("auth.register.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <AuthField id="name" label={t("auth.register.name")} autoComplete="name" maxLength={100} required disabled={pending} />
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
            label={t("auth.register.confirm")}
            type="password"
            autoComplete="new-password"
            required
            disabled={pending}
          />
          <FormAlert message={error} />
          <FormNotice message={notice} />
          <Button type="submit" className="h-10 w-full rounded-lg" disabled={pending || notice !== null}>
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
            {pending ? t("auth.register.pending") : t("auth.register.submit")}
          </Button>
          <AuthLinks>
            <span>
              {t("auth.register.haveAccount")}{" "}
              <Link href="/login" className={AUTH_LINK}>
                {t("auth.signIn.title")}
              </Link>
            </span>
          </AuthLinks>
        </form>
      </CardContent>
    </Card>
  );
}