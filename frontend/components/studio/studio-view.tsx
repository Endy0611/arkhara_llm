"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Blocks, FileText, MessagesSquare, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { deleteBotAction, listBotsAction } from "@/actions/bot.action";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { BotStatusBadge } from "@/components/studio/bot-status-badge";
import { CreateBotDialog } from "@/components/studio/create-bot-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelative } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { errorMessage, queryKeys, unwrap } from "@/lib/query";
import { toast } from "@/lib/toast";
import type { BotSummary } from "@/types/bot";

export function StudioView() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<BotSummary | null>(null);

  const bots = useQuery({ queryKey: queryKeys.botsList, queryFn: async () => unwrap(await listBotsAction()) });
  const remove = useMutation({
    mutationFn: async (id: string) => unwrap(await deleteBotAction(id)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.botsAll });
      toast.success(t("studio.deleted"));
      setDeleting(null);
    },
    onError: (error) => toast.error(t("studio.delete"), errorMessage(error)),
  });

  const newBotButton = (
    <Button onClick={() => setCreating(true)}>
      <Plus aria-hidden /> {t("studio.new")}
    </Button>
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      <PageHeader title={t("studio.title")} description={t("studio.subtitle")} actions={newBotButton} />

      {bots.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="bots-skeleton">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-36 w-full rounded-xl" />
          ))}
        </div>
      ) : bots.isError ? (
        <ErrorState title={t("studio.loadFailed")} message={errorMessage(bots.error)} onRetry={() => void bots.refetch()} />
      ) : bots.data.items.length === 0 ? (
        <EmptyState
          icon={Blocks}
          title={t("studio.empty")}
          description={t("studio.emptyHint")}
          className="[&_p:last-child]:max-w-xl"
          action={newBotButton}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {bots.data.items.map((bot) => (
            <li key={bot.id}>
              <BotCard bot={bot} onDelete={() => setDeleting(bot)} />
            </li>
          ))}
        </ul>
      )}

      <CreateBotDialog open={creating} onOpenChange={setCreating} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("studio.deleteTitle")}
        description={t("studio.deleteBody", { name: deleting?.name ?? "" })}
        confirmLabel={t("studio.delete")}
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </div>
  );
}

function BotCard({ bot, onDelete }: { bot: BotSummary; onDelete: () => void }) {
  const { t } = useI18n();
  return (
    <div className="group relative flex h-full flex-col gap-4 rounded-xl border bg-card p-4 shadow-xs transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md hover:shadow-primary/10 animate-in fade-in slide-in-from-bottom-1">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-2">
          <Link
            href={`/studio/${bot.id}`}
            className="block truncate text-base font-semibold outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {bot.name}
          </Link>
          <BotStatusBadge status={bot.status} />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="relative z-10 -mt-1 -mr-1" aria-label={t("studio.card.actions", { name: bot.name })}>
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 aria-hidden /> {t("studio.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="mt-auto grid gap-1.5 text-sm text-muted-foreground">
        <div className="flex items-center gap-2">
          <FileText className="size-4 shrink-0 text-primary" aria-hidden />
          <span>{t("studio.card.documents", { n: bot.document_count })}</span>
        </div>
        <div className="flex items-center gap-2">
          <MessagesSquare className="size-4 shrink-0 text-primary" aria-hidden />
          <span>{t("studio.card.conversations", { n: bot.conversation_count })}</span>
        </div>
        <p className="pt-1 text-xs">{t("studio.card.updated", { when: formatRelative(bot.updated_at) })}</p>
      </div>
    </div>
  );
}