"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, FileText, Loader2, Save, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { setBotDocumentsAction } from "@/actions/bot.action";
import { listDocumentsAction } from "@/actions/document.action";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { DocumentStatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/lib/i18n";
import { LIMITS } from "@/lib/limits";
import { errorMessage, queryKeys, unwrap } from "@/lib/query";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { Bot } from "@/types/bot";
import type { DocumentInfo } from "@/types/document";

const CHECKBOX = "data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground";

export function KnowledgeTab({ bot }: { bot: Bot }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  // null = no local edits; the list shows what is saved on the bot.
  const [picked, setPicked] = useState<string[] | null>(null);
  const [search, setSearch] = useState("");

  const docs = useQuery({
    queryKey: queryKeys.documents({ size: 100 }),
    queryFn: async () => unwrap(await listDocumentsAction({ size: 100 })),
  });

  const save = useMutation({
    mutationFn: async (ids: string[]) => unwrap(await setBotDocumentsAction(bot.id, ids)),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.bot(bot.id), saved);
      void queryClient.invalidateQueries({ queryKey: queryKeys.botsList });
      setPicked(null);
      toast.success(t("studio.knowledge.saved"));
    },
    onError: (error) => toast.error(t("studio.knowledge.title"), errorMessage(error)),
  });

  const { ready, notReady } = useMemo(() => {
    const items = docs.data?.items ?? [];
    const needle = search.trim().toLowerCase();
    const match = (d: DocumentInfo) => !needle || d.filename.toLowerCase().includes(needle);
    return {
      ready: items.filter((d) => d.status === "READY" && match(d)),
      notReady: items.filter((d) => d.status !== "READY" && match(d)),
    };
  }, [docs.data, search]);

  const allReadyIds = useMemo(
    () => new Set((docs.data?.items ?? []).filter((d) => d.status === "READY").map((d) => d.id)),
    [docs.data],
  );

  const current = picked ?? bot.document_ids;
  // Ids that are attached but no longer Ready (or no longer exist) are dropped on save: the backend needs READY ids.
  const saveable = current.filter((id) => allReadyIds.has(id));
  const stale = docs.isSuccess ? bot.document_ids.filter((id) => !allReadyIds.has(id)).length : 0;
  const dirty = picked !== null && (new Set(saveable).size !== new Set(bot.document_ids).size || saveable.some((id) => !bot.document_ids.includes(id)));
  const overLimit = saveable.length > LIMITS.bot.documentsMax;
  const selected = new Set(current);

  const toggle = (id: string, checked: boolean) => {
    const base = picked ?? bot.document_ids;
    setPicked(checked ? [...base.filter((x) => x !== id), id] : base.filter((x) => x !== id));
  };

  return (
    <Card className="shadow-xs">
      <CardHeader>
        <CardTitle>{t("studio.knowledge.title")}</CardTitle>
        <CardDescription>{t("studio.knowledge.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {docs.isPending ? (
          <div className="space-y-2" data-testid="knowledge-skeleton">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : docs.isError ? (
          <ErrorState message={errorMessage(docs.error)} onRetry={() => void docs.refetch()} />
        ) : docs.data.items.every((d) => d.status !== "READY") ? (
          <EmptyState
            icon={FileText}
            title={t("studio.knowledge.empty")}
            description={t("studio.knowledge.emptyHint")}
            action={
              <Button size="sm" asChild>
                <Link href="/documents">{t("studio.knowledge.goDocs")}</Link>
              </Button>
            }
          />
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-xs">
                <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("studio.knowledge.search")}
                  aria-label={t("studio.knowledge.search")}
                  maxLength={LIMITS.searchMax}
                  className="pl-8"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground" aria-live="polite">
                  {t("studio.knowledge.selected", { n: saveable.length, max: LIMITS.bot.documentsMax })}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPicked([...new Set([...saveable, ...ready.map((d) => d.id)])])}
                  disabled={ready.length === 0}
                >
                  {t("studio.knowledge.selectAll")}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setPicked([])} disabled={saveable.length === 0}>
                  {t("studio.knowledge.clear")}
                </Button>
              </div>
            </div>

            {stale > 0 ? (
              <p role="status" className="flex items-start gap-2 rounded-xl bg-highlight/10 px-3 py-2 text-sm text-highlight-foreground">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {t("studio.knowledge.dropped", { n: stale })}
              </p>
            ) : null}

            {ready.length === 0 && notReady.length === 0 ? (
              <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                {t("studio.knowledge.noMatch")}
              </p>
            ) : (
              <ul className="divide-y rounded-xl border">
                {ready.map((doc) => (
                  <DocRow key={doc.id} doc={doc} checked={selected.has(doc.id)} onChange={(checked) => toggle(doc.id, checked)} />
                ))}
                {notReady.map((doc) => (
                  <DocRow key={doc.id} doc={doc} checked={false} disabled />
                ))}
              </ul>
            )}
            {notReady.length > 0 ? <p className="text-xs text-muted-foreground">{t("studio.knowledge.notReadyHint")}</p> : null}
            {overLimit ? (
              <p role="alert" className="text-xs text-destructive">
                {t("studio.knowledge.tooMany", { max: LIMITS.bot.documentsMax })}
              </p>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPicked(null)} disabled={picked === null || save.isPending}>
                {t("studio.discard")}
              </Button>
              <Button onClick={() => save.mutate(saveable)} disabled={!dirty || overLimit || save.isPending}>
                {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
                {t("studio.knowledge.save")}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function DocRow({
  doc,
  checked,
  disabled = false,
  onChange,
}: {
  doc: DocumentInfo;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}) {
  const { t } = useI18n();
  const id = `bot-doc-${doc.id}`;
  return (
    <li className={cn("flex items-center gap-3 px-3 py-2.5 transition-colors", !disabled && "hover:bg-muted/50", disabled && "opacity-60")}>
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onChange?.(value === true)}
        className={CHECKBOX}
      />
      <label htmlFor={id} className={cn("min-w-0 flex-1", disabled ? "cursor-not-allowed" : "cursor-pointer")}>
        <span className="block truncate text-sm font-medium">{doc.filename}</span>
        <span className="block text-xs text-muted-foreground">
          {doc.page_count !== null ? t("studio.knowledge.pages", { n: doc.page_count }) : "—"}
        </span>
      </label>
      {disabled ? <DocumentStatusBadge status={doc.status} /> : null}
    </li>
  );
}