"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  ShieldCheck,
  Upload,
} from "lucide-react";
import Link from "next/link";

import { listConversationsAction } from "@/actions/conversation.action";
import { listDocumentsAction } from "@/actions/document.action";
import { SetupChecklist } from "@/components/dashboard/setup-checklist";
import { SystemStatusPanel } from "@/components/dashboard/system-status-panel";
import { AppLogoMark } from "@/components/layout/app-logo";
import { DocumentStatusBadge } from "@/components/shared/status-badge";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useNewChat } from "@/hooks/use-new-chat";
import { formatRelative } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { errorMessage, queryKeys, unwrap } from "@/lib/query";

const RECENT = 5;

export function DashboardView() {
  const newChat = useNewChat();
  const { t } = useI18n();
  const documents = useQuery({
    queryKey: queryKeys.documents({ size: RECENT }),
    queryFn: async () => unwrap(await listDocumentsAction({ size: RECENT })),
    refetchInterval: (q) => ((q.state.data?.counts.processing ?? 0) > 0 ? 3000 : false),
  });
  const conversations = useQuery({
    queryKey: queryKeys.conversations({ size: RECENT }),
    queryFn: async () => unwrap(await listConversationsAction(1, RECENT)),
  });

  const counts = documents.data?.counts;
  const stats = [
    { label: t("dash.stat.documents"), value: counts?.total, icon: FileText, tone: "bg-primary/10 text-primary" },
    { label: t("dash.stat.indexed"), value: counts?.ready, icon: CheckCircle2, tone: "bg-success/10 text-success" },
    { label: t("dash.stat.failed"), value: counts?.failed, icon: AlertTriangle, tone: "bg-destructive/10 text-destructive" },
    { label: t("dash.stat.conversations"), value: conversations.data?.total, icon: MessageSquare, tone: "bg-highlight/15 text-highlight-foreground" },
  ];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      <section className="relative overflow-hidden rounded-2xl border bg-card px-5 py-6 shadow-xs sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-primary/15 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 size-64 rounded-full bg-highlight/15 blur-3xl" aria-hidden />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <AppLogoMark className="hidden size-12 sm:block" />
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-highlight/30 bg-highlight/10 px-2.5 py-0.5 text-xs font-medium text-highlight-foreground">
                <ShieldCheck className="size-3.5" aria-hidden /> {t("dash.badge")}
              </span>
              <h1 className="text-2xl font-semibold tracking-tight text-balance md:text-3xl">{t("dash.welcome", { name: "អក្ខរា" })}</h1>
              <p className="max-w-xl text-sm text-pretty text-muted-foreground md:text-base">
                {t("dash.intro")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="lg" asChild>
              <Link href="/documents">
                <Upload aria-hidden /> {t("dash.upload")}
              </Link>
            </Button>
            <Button size="lg" onClick={() => newChat.mutate()} disabled={newChat.isPending} className="shadow-sm shadow-primary/25">
              {newChat.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <MessageSquarePlus aria-hidden />}
              {t("nav.newChat")}
            </Button>
          </div>
        </div>
      </section>

      <SetupChecklist counts={counts} conversationTotal={conversations.data?.total} />

      <section aria-label="Statistics" className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label} className="card-hover gap-1 py-4 shadow-xs">
            <CardContent className="flex items-center justify-between gap-3 px-4 sm:px-5">
              <div>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
                {stat.value === undefined ? (
                  documents.isError || conversations.isError ? (
                    <p className="text-2xl font-semibold">—</p>
                  ) : (
                    <Skeleton className="mt-1 h-7 w-10" />
                  )
                ) : (
                  <p className="text-2xl font-semibold tracking-tight tabular-nums md:text-3xl">{stat.value}</p>
                )}
              </div>
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${stat.tone}`}>
                <stat.icon className="size-5" aria-hidden />
              </span>
            </CardContent>
          </Card>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{t("dash.recentDocs")}</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/documents">{t("dash.viewAll")}</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {documents.isPending ? (
              <ListSkeleton />
            ) : documents.isError ? (
              <ErrorState message={errorMessage(documents.error)} onRetry={() => void documents.refetch()} />
            ) : documents.data.items.length === 0 ? (
              <EmptyState
                icon={Upload}
                title={t("dash.noDocs")}
                description={t("dash.noDocsHint")}
                action={
                  <Button size="sm" asChild>
                    <Link href="/documents">{t("dash.upload")}</Link>
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y">
                {documents.data.items.map((doc) => (
                  <li key={doc.id} className="flex items-center justify-between gap-3 py-2.5">
                    <Link href={`/documents/${doc.id}`} className="min-w-0 truncate text-sm font-medium hover:underline">
                      {doc.filename}
                    </Link>
                    <span className="flex shrink-0 items-center gap-3">
                      <span className="hidden text-xs text-muted-foreground sm:inline">
                        {formatRelative(doc.created_at)}
                      </span>
                      <DocumentStatusBadge status={doc.status} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader>
            <CardTitle>{t("dash.recentChats")}</CardTitle>
          </CardHeader>
          <CardContent>
            {conversations.isPending ? (
              <ListSkeleton />
            ) : conversations.isError ? (
              <ErrorState message={errorMessage(conversations.error)} onRetry={() => void conversations.refetch()} />
            ) : conversations.data.items.length === 0 ? (
              <EmptyState
                icon={MessageSquare}
                title={t("dash.noChats")}
                description={t("dash.noChatsHint")}
                action={
                  <Button size="sm" onClick={() => newChat.mutate()} disabled={newChat.isPending}>
                    {t("nav.newChat")}
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y">
                {conversations.data.items.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                    <Link href={`/chat/${c.id}`} className="min-w-0 truncate text-sm font-medium hover:underline">
                      {c.title}
                    </Link>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatRelative(c.updated_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <SystemStatusPanel />
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-6 w-full" />
      ))}
    </div>
  );
}
