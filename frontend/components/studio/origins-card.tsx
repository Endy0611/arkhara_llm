"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Globe, Loader2, Plus, Save, X } from "lucide-react";
import { useState } from "react";

import { setBotOriginsAction } from "@/actions/bot.action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeOrigin, offendingOrigin } from "@/lib/bot-utils";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { LIMITS } from "@/lib/limits";
import { ActionError, errorMessage, queryKeys, unwrap } from "@/lib/query";
import { toast } from "@/lib/toast";
import type { Bot } from "@/types/bot";

const REASONS = {
  empty: "studio.origins.err.empty",
  scheme: "studio.origins.err.scheme",
  path: "studio.origins.err.path",
  wildcard: "studio.origins.err.wildcard",
  invalid: "studio.origins.err.invalid",
} as const satisfies Record<string, MessageKey>;

export function OriginsCard({ bot, onSaved }: { bot: Bot; onSaved?: () => void }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  // null = no local edits.
  const [list, setList] = useState<string[] | null>(null);
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const origins = list ?? bot.allowed_origins;
  const dirty = list !== null && JSON.stringify(list) !== JSON.stringify(bot.allowed_origins);

  const save = useMutation({
    mutationFn: async (values: string[]) => unwrap(await setBotOriginsAction(bot.id, values)),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.bot(bot.id), saved);
      setList(null);
      setServerError(null);
      onSaved?.();
      toast.success(t("studio.origins.saved"));
    },
    onError: (error) => {
      if (error instanceof ActionError && error.code === "INVALID_ORIGIN") {
        const offending = offendingOrigin(error.info.details);
        setServerError(`${offending ? `${t("studio.origins.rejected", { origin: offending })} ` : ""}${error.message}`);
      }
      toast.error(t("studio.origins.title"), errorMessage(error));
    },
  });

  const add = () => {
    const checked = normalizeOrigin(input);
    if (!checked.ok) {
      setInputError(t(REASONS[checked.reason]));
      return;
    }
    if (origins.includes(checked.origin)) {
      setInputError(t("studio.origins.err.duplicate"));
      return;
    }
    if (origins.length >= LIMITS.bot.originsMax) {
      setInputError(t("studio.origins.err.limit", { max: LIMITS.bot.originsMax }));
      return;
    }
    setList([...origins, checked.origin]);
    setInput("");
    setInputError(null);
    setServerError(null);
  };

  return (
    <Card className="shadow-xs" id="origins">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Globe className="size-4 text-primary" aria-hidden /> {t("studio.origins.title")}
        </CardTitle>
        <CardDescription>{t("studio.origins.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <Label htmlFor="bot-origin-input">{t("studio.origins.label")}</Label>
          <div className="flex gap-2">
            <Input
              id="bot-origin-input"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setInputError(null);
              }}
              placeholder="https://example.com"
              maxLength={LIMITS.bot.originMax}
              spellCheck={false}
              inputMode="url"
              aria-invalid={Boolean(inputError)}
            />
            <Button type="submit" variant="outline" disabled={origins.length >= LIMITS.bot.originsMax}>
              <Plus aria-hidden /> {t("studio.origins.add")}
            </Button>
          </div>
          {inputError ? (
            <p role="alert" className="text-xs text-destructive">
              {inputError}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">{t("studio.origins.hint")}</p>
          )}
        </form>

        {origins.length === 0 ? (
          <p className="rounded-xl border border-dashed px-3 py-4 text-sm text-muted-foreground">{t("studio.origins.empty")}</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {origins.map((origin) => (
              <li key={origin} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0 font-mono text-sm break-all">{origin}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("studio.origins.remove", { origin })}
                  onClick={() => setList(origins.filter((o) => o !== origin))}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}

        {serverError ? (
          <p role="alert" className="flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {serverError}
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => { setList(null); setServerError(null); }} disabled={!dirty || save.isPending}>
            {t("studio.discard")}
          </Button>
          <Button onClick={() => save.mutate(origins)} disabled={!dirty || save.isPending}>
            {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
            {t("studio.origins.save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}