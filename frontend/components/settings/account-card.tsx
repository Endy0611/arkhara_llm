"use client";

import { KeyRound, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { AuthField, FormAlert, StrengthMeter } from "@/components/auth/auth-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { checkPassword } from "@/lib/auth-password";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** Settings -> Account: the signed-in email and a password change (needs the current password). */
export function AccountCard() {
  const { t } = useI18n();
  const session = authClient.useSession();
  const [password, setPassword] = useState("");
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const problem = checkPassword(password, String(form.get("confirm-new") ?? ""));
    if (problem) {
      setError(t(`auth.password.${problem}` as MessageKey));
      return;
    }
    setPending(true);
    setError(null);
    const { error: failed } = await authClient
      .changePassword({
        currentPassword: String(form.get("current") ?? ""),
        newPassword: password,
        revokeOtherSessions: revokeOthers,
      })
      .catch(() => ({ error: { status: 0 } }));
    setPending(false);
    if (failed) {
      setError(t("auth.account.failed"));
      return;
    }
    formElement.reset();
    setPassword("");
    toast.success(t("auth.account.saved"));
  }

  const email = session.data?.user.email ?? "…";
  return (
    <Card id="account" className="scroll-mt-20 shadow-xs">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-4 text-primary" aria-hidden /> {t("auth.account.title")}
        </CardTitle>
        <CardDescription>{t("auth.account.subtitle", { email })}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4 sm:max-w-md">
          {/* Hidden username field helps password managers update the right entry. */}
          <input type="text" name="username" autoComplete="username" value={session.data?.user.email ?? ""} readOnly hidden />
          <AuthField id="current" label={t("auth.account.current")} type="password" autoComplete="current-password" required disabled={pending} />
          <AuthField
            id="new"
            label={t("auth.account.new")}
            type="password"
            autoComplete="new-password"
            required
            disabled={pending}
            hint={t("auth.password.hint")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <StrengthMeter password={password} />
          <AuthField id="confirm-new" label={t("auth.account.confirm")} type="password" autoComplete="new-password" required disabled={pending} />
          <div className="flex items-center gap-2">
            <Checkbox id="revoke-others" checked={revokeOthers} onCheckedChange={(v) => setRevokeOthers(v === true)} disabled={pending} />
            <Label htmlFor="revoke-others" className="font-normal">
              {t("auth.account.revoke")}
            </Label>
          </div>
          <FormAlert message={error} />
          <Button type="submit" className="w-fit" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
            {t("auth.account.submit")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}