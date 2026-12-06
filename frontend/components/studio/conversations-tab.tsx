"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, MessagesSquare, User } from "lucide-react";
import { useState } from "react";

import {
  getBotConversationMessagesAction,
  getBotStatsAction,
  listBotConversationsAction,
} from "@/actions/bot.action";
import { AppLogoMark } from "@/components/layout/app-logo";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelative } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { errorMessage, queryKeys, unwrap } from "@/lib/query";
import { cn } from "@/lib/utils";
import type { BotConversation, BotStats } from "@/types/bot";

const PAGE_SIZE = 20;
const PERIODS = [7, 30] as const;

export function ConversationsTab({ botId }: { botId: string }) {
  const { t } = useI18n();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(7);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<BotConversation | null>(null);

  const stats = useQuery({
    queryKey: queryKeys.botStats(botId, days),
    queryFn: async () => unwrap(await getBotStatsAction(botId, days)),
  });
  const list = useQuery({
    queryKey: queryKeys.botConversations(botId, page),
    queryFn: async () => unwrap(await listBotConversationsAction(botId, page, PAGE_SIZE)),
    placeholderData: keepPreviousData,
  });
  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-6">
      <Card className="shadow-xs">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle>{t("studio.conv.title")}</CardTitle>
            <CardDescription>{t("studio.conv.unansweredHint")}</CardDescription>
          </div>
          <div role="group" aria-label={t("studio.conv.title")} className="inline-flex w-fit rounded-lg bg-muted p-[3px]">
            {PERIODS.map((period) => (
              <button
                key={period}
                type="button"
                aria-pressed={days === period}
                onClick={() => setDays(period)}
                className={cn(
                  "rounded-md px-3 py-1 text-sm font-medium text-muted-foreground transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  days === period && "bg-background text-foreground shadow-sm",
                )}
              >
                {t("studio.conv.days", { n: period })}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {stats.isPending ? (
            <div className="grid gap-3 sm:grid-cols-3" data-testid="stats-skeleton">
              {Array.from({ length: 3 }, (_, i) => (
                <Skeleton key={i} className="h-20 w-full rounded-xl" />
              ))}
            </div>
          ) : stats.isError ? (
            <ErrorState message={errorMessage(stats.error)} onRetry={() => void stats.refetch()} />
          ) : (
            <StatsPanel stats={stats.data} />
          )}
        </CardContent>
      </Card>

      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle>{t("studio.conv.list")}</CardTitle>
          <CardDescription>{t("studio.conv.listHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {list.isPending ? (
            <div className="space-y-2" data-testid="conversations-skeleton">
              {Array.from({ length: 3 }, (_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : list.isError ? (
            <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />
          ) : list.data.items.length === 0 ? (
            <EmptyState icon={MessagesSquare} title={t("studio.conv.empty")} description={t("studio.conv.emptyHint")} />
          ) : (
            <>
              <ul className="divide-y rounded-xl border">
                {list.data.items.map((conversation) => (
                  <li key={conversation.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        <span className="font-mono">{t("studio.conv.visitor", { label: conversation.visitor_label })}</span>
                        {conversation.unanswered ? (
                          <Badge variant="outline" className="border-warning/40 bg-warning/10 text-warning">
                            {t("studio.conv.unansweredBadge")}
                          </Badge>
                        ) : null}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t("studio.conv.messageCount", { n: conversation.message_count })}
                        {conversation.last_message_at
                          ? ` · ${t("studio.conv.last", { when: formatRelative(conversation.last_message_at) })}`
                          : ""}
                      </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => setOpen(conversation)}>
                      {t("studio.conv.view")}
                    </Button>
                  </li>
                ))}
              </ul>
              {totalPages > 1 ? (
                <div className="flex items-center justify-end gap-2">
                  <span className="text-sm text-muted-foreground">{t("docs.page", { page, total: totalPages })}</span>
                  <Button variant="outline" size="icon-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
                    <ChevronLeft aria-hidden />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    aria-label="Next page"
                  >
                    <ChevronRight aria-hidden />
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <TranscriptDialog botId={botId} conversation={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function StatsPanel({ stats }: { stats: BotStats }) {
  const { t } = useI18n();
  const cards = [
    { id: "conversations", label: t("studio.conv.conversations"), value: stats.conversations },
    { id: "messages", label: t("studio.conv.messages"), value: stats.messages },
    { id: "unanswered", label: t("studio.conv.unanswered"), value: stats.unanswered },
  ];
  return (
    <div className="space-y-5">
      <dl className="grid gap-3 sm:grid-cols-3">
        {cards.map((card) => (
          <div key={card.id} data-testid={`stat-${card.id}`} className="rounded-xl border bg-card px-4 py-3">
            <dt className="text-xs text-muted-foreground">{card.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{card.value}</dd>
          </div>
        ))}
      </dl>
      <DailyChart stats={stats} />
    </div>
  );
}

function shortDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** A bar chart made of plain divs: no chart library. Each bar carries its date and count as a tooltip. */
function DailyChart({ stats }: { stats: BotStats }) {
  const { t } = useI18n();
  const max = Math.max(1, ...stats.daily.map((d) => d.messages));
  const total = stats.daily.reduce((sum, d) => sum + d.messages, 0);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{t("studio.conv.daily")}</p>
      {stats.daily.length === 0 || total === 0 ? (
        <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">{t("studio.conv.noMessages")}</p>
      ) : (
        <>
          <div
            role="img"
            aria-label={t("studio.conv.chart", { n: stats.days, total })}
            className="flex h-32 items-end gap-0.5 rounded-xl border bg-muted/30 px-2 pt-2 sm:gap-1"
          >
            {stats.daily.map((day) => (
              <div key={day.date} className="flex h-full min-w-0 flex-1 items-end" title={`${shortDate(day.date)}: ${day.messages}`}>
                <div
                  data-testid="chart-bar"
                  className="w-full rounded-t bg-primary/70 transition-[height] duration-500 hover:bg-primary"
                  style={{ height: `${Math.max(day.messages > 0 ? 4 : 1, (day.messages / max) * 100)}%` }}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-between text-[11px] text-muted-foreground" aria-hidden>
            <span>{shortDate(stats.daily[0].date)}</span>
            <span>{shortDate(stats.daily[stats.daily.length - 1].date)}</span>
          </div>
        </>
      )}
    </div>
  );
}

function TranscriptDialog({
  botId,
  conversation,
  onClose,
}: {
  botId: string;
  conversation: BotConversation | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const id = conversation?.id ?? null;
  const messages = useQuery({
    queryKey: queryKeys.botMessages(botId, id ?? ""),
    queryFn: async () => unwrap(await getBotConversationMessagesAction(botId, id as string)),
    enabled: id !== null,
  });
  return (
    <Dialog open={conversation !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {t("studio.conv.transcript")}
            {conversation ? <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">{conversation.visitor_label}</span> : null}
          </DialogTitle>
          <DialogDescription>{t("studio.conv.transcriptHint")}</DialogDescription>
        </DialogHeader>
        {messages.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : messages.isError ? (
          <ErrorState message={errorMessage(messages.error)} onRetry={() => void messages.refetch()} />
        ) : messages.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("studio.conv.noneInConversation")}</p>
        ) : (
          <ol className="space-y-4">
            {messages.data.map((message) => (
              <li key={message.id} className="flex gap-3">
                {message.role === "USER" ? (
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted" aria-hidden>
                    <User className="size-4" />
                  </span>
                ) : (
                  <AppLogoMark className="mt-0.5 size-7" />
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">{t(`studio.conv.role.${message.role}`)}</p>
                  <p className="text-sm break-words whitespace-pre-wrap">{message.content}</p>
                  {message.role === "ASSISTANT" && message.status === "COMPLETE" && message.sources.length === 0 ? (
                    <Badge variant="outline" className="border-warning/40 bg-warning/10 text-warning">
                      {t("studio.conv.noSources")}
                    </Badge>
                  ) : null}
                  {message.sources.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {message.sources.map((source) => (
                        <span key={source.label} className="rounded-md border px-2 py-0.5 text-xs text-muted-foreground">
                          <span className="mr-1 font-mono font-semibold text-primary">{source.label}</span>
                          {source.document_name} · p. {source.page_number}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}