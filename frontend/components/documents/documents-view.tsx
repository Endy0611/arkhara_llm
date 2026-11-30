"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { listDocumentsAction } from "@/actions/document.action";
import { UploadDropzone } from "@/components/documents/upload-dropzone";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DocumentStatusBadge } from "@/components/shared/status-badge";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDocumentMutations } from "@/hooks/use-document-mutations";
import { useSampleDocument } from "@/hooks/use-sample-document";
import { formatBytes, formatRelative } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { LIMITS } from "@/lib/limits";
import { errorMessage, queryKeys, unwrap } from "@/lib/query";
import type { DocumentInfo } from "@/types/document";

const PAGE_SIZE = 20;
const POLL_MS = 2000;

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

export function DocumentsView() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState<DocumentInfo | null>(null);
  const debounced = useDebounced(search.trim(), 300);
  const { reprocess, remove, reprocessAll } = useDocumentMutations(() => setDeleting(null));
  const sample = useSampleDocument();
  const { t } = useI18n();

  const query = useQuery({
    queryKey: queryKeys.documents({ page, size: PAGE_SIZE, search: debounced }),
    queryFn: async () =>
      unwrap(await listDocumentsAction({ page, size: PAGE_SIZE, search: debounced || undefined })),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.items.some((d) => d.status === "PROCESSING") ? POLL_MS : false),
  });

  const totalPages = query.data ? Math.max(1, Math.ceil(query.data.total / PAGE_SIZE)) : 1;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      <PageHeader
        title={t("docs.title")}
        description={t("docs.subtitle")}
      />
      <UploadDropzone />

      {query.data && query.data.counts.outdated > 0 ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-highlight/40 bg-highlight/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-highlight-foreground" aria-hidden />
            <div className="space-y-0.5 text-sm">
              <p className="font-medium">{t("docs.outdatedTitle", { n: query.data.counts.outdated })}</p>
              <p className="text-muted-foreground">{t("docs.outdatedBody")}</p>
            </div>
          </div>
          <Button size="sm" onClick={() => reprocessAll.mutate()} disabled={reprocessAll.isPending}>
            {reprocessAll.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
            {t("docs.reprocessAll")}
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t("docs.search")}
            maxLength={LIMITS.searchMax}
            className="pl-8"
            aria-label={t("docs.search")}
          />
        </div>
        {query.data ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {t("docs.counts", {
              ready: query.data.counts.ready,
              processing: query.data.counts.processing,
              failed: query.data.counts.failed,
            })}
          </p>
        ) : null}
      </div>

      {query.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : query.data.items.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={debounced ? t("docs.noMatch") : t("docs.empty")}
          description={debounced ? t("docs.noMatchHint", { query: debounced }) : t("docs.emptyHint")}
          action={
            debounced ? undefined : (
              <Button size="sm" variant="outline" onClick={() => sample.mutate()} disabled={sample.isPending}>
                {sample.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
                {t("setup.sample")}
              </Button>
            )
          }
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("docs.col.filename")}</TableHead>
                  <TableHead>{t("docs.col.status")}</TableHead>
                  <TableHead className="text-right">{t("docs.col.size")}</TableHead>
                  <TableHead className="text-right">{t("docs.col.pages")}</TableHead>
                  <TableHead className="text-right">{t("docs.col.chunks")}</TableHead>
                  <TableHead>{t("docs.col.uploaded")}</TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.items.map((doc) => (
                  <TableRow key={doc.id}>
                    <TableCell className="max-w-64">
                      <Link href={`/documents/${doc.id}`} className="block truncate font-medium hover:underline">
                        {doc.filename}
                      </Link>
                      {doc.status === "FAILED" && doc.error_message ? (
                        <p className="truncate text-xs text-destructive" title={doc.error_message}>
                          {doc.error_message}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <DocumentStatusBadge status={doc.status} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatBytes(doc.file_size)}</TableCell>
                    <TableCell className="text-right tabular-nums">{doc.page_count ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{doc.status === "READY" ? doc.chunk_count : "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatRelative(doc.created_at)}</TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${doc.filename}`}>
                            <MoreHorizontal aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem asChild>
                            <Link href={`/documents/${doc.id}`}>
                              <Eye aria-hidden /> {t("docs.view")}
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={doc.status === "PROCESSING" || reprocess.isPending}
                            onSelect={() => reprocess.mutate(doc.id)}
                          >
                            <RefreshCw aria-hidden /> {t("docs.reprocess")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={doc.status === "PROCESSING"}
                            onSelect={() => setDeleting(doc)}
                          >
                            <Trash2 aria-hidden /> {t("docs.delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {totalPages > 1 ? (
            <div className="flex items-center justify-end gap-2">
              <span className="text-sm text-muted-foreground">
                {t("docs.page", { page, total: totalPages })}
              </span>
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

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("docs.deleteTitle")}
        description={t("docs.deleteBody", { name: deleting?.filename ?? "" })}
        confirmLabel={t("docs.delete")}
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </div>
  );
}
