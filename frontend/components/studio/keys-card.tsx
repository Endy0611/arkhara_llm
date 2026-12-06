"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, Plus, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { createBotKeyAction, revokeBotKeyAction } from "@/actions/bot.action";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CopyButton } from "@/components/shared/copy-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { activeKeys } from "@/lib/bot-utils";
import { formatRelative } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { LIMITS } from "@/lib/limits";
import { errorMessage, queryKeys, unwrap } from "@/lib/query";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { Bot, BotKey, CreatedKey } from "@/types/bot";

interface Props {
  bot: Bot;
  freshKey: CreatedKey | null;
  onFreshKey: (key: CreatedKey | null) => void;
  onChanged?: () => void;
}

export function KeysCard({ bot, freshKey, onFreshKey, onChanged }: Props) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  // The dialog that shows the full key. Closing it never forgets the key: the snippet still uses `freshKey`.
  const [revealed, setRevealed] = useState<CreatedKey | null>(null);
  const [revoking, setRevoking] = useState<BotKey | null>(null);

  const refreshBot = () => queryClient.invalidateQueries({ queryKey: queryKeys.bot(bot.id) });

  const create = useMutation({
    mutationFn: async () => unwrap(await createBotKeyAction(bot.id)),
    onSuccess: (created) => {
      onFreshKey(created);
      setRevealed(created);
      onChanged?.();
      void refreshBot();
      toast.success(t("studio.keys.created"));
    },
    onError: (error) => toast.error(t("studio.keys.title"), errorMessage(error)),
  });

  const revoke = useMutation({
    mutationFn: async (key: BotKey) => {
      unwrap(await revokeBotKeyAction(bot.id, key.id));
      return key;
    },
    onSuccess: (key) => {
      if (freshKey?.id === key.id) onFreshKey(null);
      setRevoking(null);
      void refreshBot();
      toast.success(t("studio.keys.revokedDone"));
    },
    onError: (error) => toast.error(t("studio.keys.title"), errorMessage(error)),
  });

  const atLimit = activeKeys(bot.keys).length >= LIMITS.bot.activeKeysMax;

  return (
    <Card className="shadow-xs" id="keys">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-4 text-primary" aria-hidden /> {t("studio.keys.title")}
        </CardTitle>
        <CardDescription>{t("studio.keys.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {bot.keys.length === 0 ? (
          <p className="rounded-xl border border-dashed px-3 py-4 text-sm text-muted-foreground">{t("studio.keys.empty")}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("studio.keys.col.key")}</TableHead>
                  <TableHead>{t("studio.keys.col.created")}</TableHead>
                  <TableHead>{t("studio.keys.col.lastUsed")}</TableHead>
                  <TableHead>{t("studio.keys.col.status")}</TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">{t("studio.keys.revoke")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bot.keys.map((key) => {
                  const isRevoked = key.revoked_at !== null;
                  return (
                    <TableRow key={key.id} className={cn(isRevoked && "opacity-60")}>
                      <TableCell className="font-mono text-xs">{key.prefix}…</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{formatRelative(key.created_at)}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {key.last_used_at ? formatRelative(key.last_used_at) : t("studio.keys.never")}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={isRevoked ? "border-border text-muted-foreground" : "border-success/30 bg-success/10 text-success"}
                        >
                          {isRevoked ? t("studio.keys.revoked") : t("studio.keys.active")}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {isRevoked ? null : (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            aria-label={t("studio.keys.revokeFor", { prefix: key.prefix })}
                            onClick={() => setRevoking(key)}
                          >
                            {t("studio.keys.revoke")}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => create.mutate()} disabled={create.isPending || atLimit}>
            {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
            {create.isPending ? t("studio.keys.creating") : t("studio.keys.create")}
          </Button>
          {atLimit ? <p className="text-xs text-muted-foreground">{t("studio.keys.limit", { max: LIMITS.bot.activeKeysMax })}</p> : null}
        </div>
      </CardContent>

      <Dialog open={revealed !== null} onOpenChange={(open) => !open && setRevealed(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("studio.keys.newTitle")}</DialogTitle>
            <DialogDescription className="sr-only">{t("studio.keys.newWarning")}</DialogDescription>
          </DialogHeader>
          <p role="alert" className="flex items-start gap-2 rounded-xl bg-highlight/10 px-3 py-2 text-sm text-highlight-foreground">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {t("studio.keys.newWarning")}
          </p>
          <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-2">
            <code data-testid="new-key" className="min-w-0 flex-1 font-mono text-xs break-all select-all">
              {revealed?.key}
            </code>
            <CopyButton text={revealed?.key ?? ""} label={t("studio.keys.copyKey")} toastTitle={t("studio.keys.keyCopied")} />
          </div>
          <DialogFooter>
            <Button onClick={() => setRevealed(null)}>{t("studio.keys.done")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title={t("studio.keys.revokeTitle")}
        description={t("studio.keys.revokeBody", { prefix: revoking?.prefix ?? "" })}
        confirmLabel={t("studio.keys.revoke")}
        pending={revoke.isPending}
        pendingLabel={t("studio.keys.revoking")}
        onConfirm={() => revoking && revoke.mutate(revoking)}
      />
    </Card>
  );
}