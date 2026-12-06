"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Loader2, PowerOff, Rocket, Undo2, XCircle } from "lucide-react";
import { useState } from "react";

import { getBotEmbedAction, setBotStatusAction } from "@/actions/bot.action";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { BotStatusBadge } from "@/components/studio/bot-status-badge";
import { EmbedCard } from "@/components/studio/embed-card";
import { KeysCard } from "@/components/studio/keys-card";
import { OriginsCard } from "@/components/studio/origins-card";
import type { StudioTab } from "@/components/studio/bot-detail-view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { activeKeys, missingFromDetails } from "@/lib/bot-utils";
import { useI18n } from "@/lib/i18n";
import { ActionError, errorMessage, queryKeys, unwrap } from "@/lib/query";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { Bot, BotMissing, BotStatus, CreatedKey } from "@/types/bot";

interface Props {
  bot: Bot;
  /** The key created in this visit. Only ever held in component state. */
  freshKey: CreatedKey | null;
  onFreshKey: (key: CreatedKey | null) => void;
  onNavigate?: (tab: StudioTab) => void;
}

export function PublishTab({ bot, freshKey, onFreshKey, onNavigate }: Props) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  // What the server said is missing on the last failed publish (BOT_NOT_READY details.missing).
  const [missing, setMissing] = useState<BotMissing[]>([]);
  const [confirmDisable, setConfirmDisable] = useState(false);

  const embed = useQuery({
    queryKey: queryKeys.botEmbed(bot.id),
    queryFn: async () => unwrap(await getBotEmbedAction(bot.id)),
  });

  const changeStatus = useMutation({
    mutationFn: async (status: BotStatus) => unwrap(await setBotStatusAction(bot.id, status)),
    onSuccess: (saved, status) => {
      queryClient.setQueryData(queryKeys.bot(bot.id), saved);
      void queryClient.invalidateQueries({ queryKey: queryKeys.botsList });
      setMissing([]);
      setConfirmDisable(false);
      toast.success(
        status === "PUBLISHED" ? t("studio.publish.published") : status === "DISABLED" ? t("studio.publish.disabled") : t("studio.publish.drafted"),
      );
    },
    onError: (error) => {
      setConfirmDisable(false);
      if (error instanceof ActionError && error.code === "BOT_NOT_READY") {
        setMissing(missingFromDetails(error.info.details));
        toast.error(t("studio.publish.notReady"), error.message);
        return;
      }
      toast.error(t("studio.publish.status"), errorMessage(error));
    },
  });

  const keys = activeKeys(bot.keys);
  const serverUrl = embed.isPending ? "checking" : embed.isError ? "unknown" : embed.data.public_base_url ? "ok" : "missing";
  const checklist: { id: string; ok: boolean | null; label: string; hint: string; serverSaysMissing: boolean; action?: () => void }[] = [
    {
      id: "documents",
      ok: bot.document_ids.length > 0 && !missing.includes("documents"),
      label: t("studio.check.documents"),
      hint: t("studio.check.documentsHint"),
      serverSaysMissing: missing.includes("documents"),
      action: onNavigate ? () => onNavigate("knowledge") : undefined,
    },
    {
      id: "keys",
      ok: keys.length > 0 && !missing.includes("keys"),
      label: t("studio.check.keys"),
      hint: t("studio.check.keysHint"),
      serverSaysMissing: missing.includes("keys"),
    },
    {
      id: "origins",
      ok: bot.allowed_origins.length > 0 && !missing.includes("origins"),
      label: t("studio.check.origins"),
      hint: t("studio.check.originsHint"),
      serverSaysMissing: missing.includes("origins"),
    },
    {
      id: "server",
      ok: serverUrl === "ok" ? true : serverUrl === "missing" ? false : null,
      label: t("studio.check.server"),
      hint: serverUrl === "checking" ? t("studio.check.serverChecking") : t("studio.check.serverHint"),
      serverSaysMissing: false,
    },
  ];

  const busy = changeStatus.isPending;
  const set = (status: BotStatus) => changeStatus.mutate(status);

  return (
    <div className="space-y-6">
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            {t("studio.publish.status")} <BotStatusBadge status={bot.status} />
          </CardTitle>
          <CardDescription>{t(`studio.publish.statusHint.${bot.status}`)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {bot.status !== "PUBLISHED" ? (
              <Button onClick={() => set("PUBLISHED")} disabled={busy}>
                {busy && changeStatus.variables === "PUBLISHED" ? <Loader2 className="animate-spin" aria-hidden /> : <Rocket aria-hidden />}
                {bot.status === "DISABLED" ? t("studio.publish.publishAgain") : t("studio.publish.publish")}
              </Button>
            ) : (
              <Button variant="destructive" onClick={() => setConfirmDisable(true)} disabled={busy}>
                <PowerOff aria-hidden /> {t("studio.publish.disable")}
              </Button>
            )}
            {bot.status !== "DRAFT" ? (
              <Button variant="outline" onClick={() => set("DRAFT")} disabled={busy}>
                <Undo2 aria-hidden /> {t("studio.publish.toDraft")}
              </Button>
            ) : null}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">{t("studio.publish.checklist")}</p>
            <ul className="grid gap-2" aria-label={t("studio.publish.checklist")}>
              {checklist.map((item) => (
                <li
                  key={item.id}
                  data-testid={`check-${item.id}`}
                  data-state={item.ok === null ? "pending" : item.ok ? "done" : "missing"}
                  className={cn(
                    "flex items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors",
                    item.ok === false && item.serverSaysMissing && "border-destructive/40 bg-destructive/5",
                  )}
                >
                  {item.ok === null ? (
                    <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  ) : item.ok ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  ) : (
                    <XCircle className={cn("mt-0.5 size-4 shrink-0", item.serverSaysMissing ? "text-destructive" : "text-muted-foreground")} aria-hidden />
                  )}
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium">{item.label}</p>
                    {item.ok !== true ? (
                      <p className="text-xs text-muted-foreground">
                        {item.serverSaysMissing ? `${t("studio.check.missingFromServer")} ` : ""}
                        {item.hint}
                      </p>
                    ) : null}
                  </div>
                  {item.ok === false && item.action ? (
                    <Button variant="outline" size="xs" onClick={item.action}>
                      {t("studio.check.openKnowledge")}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>

      <OriginsCard bot={bot} onSaved={() => setMissing((m) => m.filter((x) => x !== "origins"))} />
      <KeysCard
        bot={bot}
        freshKey={freshKey}
        onFreshKey={onFreshKey}
        onChanged={() => setMissing((m) => m.filter((x) => x !== "keys"))}
      />
      <EmbedCard embed={embed} freshKey={freshKey} />

      <ConfirmDialog
        open={confirmDisable}
        onOpenChange={setConfirmDisable}
        title={t("studio.publish.disableTitle")}
        description={t("studio.publish.disableBody")}
        confirmLabel={t("studio.publish.disable")}
        pending={busy}
        pendingLabel={t("studio.publish.disabling")}
        onConfirm={() => set("DISABLED")}
      />
    </div>
  );
}