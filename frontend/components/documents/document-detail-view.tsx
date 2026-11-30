"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Loader2, MessageSquarePlus, RefreshCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { getDocumentAction, getDocumentChunksAction, getDocumentPreviewAction } from "@/actions/document.action";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DocumentStatusBadge } from "@/components/shared/status-badge";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDocumentMutations } from "@/hooks/use-document-mutations";
import { useNewChat } from "@/hooks/use-new-chat";
import { useI18n } from "@/lib/i18n";
import { formatBytes, formatDateTime, formatDuration } from "@/lib/format";
import { ActionError, errorMessage, queryKeys, unwrap } from "@/lib/query";
import type { DocumentInfo } from "@/types/document";
import { FileText, Layers } from "lucide-react";

const CHUNK_PAGE = 20;

export function DocumentDetailView({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [tab, setTab] = useState("overview");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { reprocess, remove } = useDocumentMutations(() => router.push("/documents"));
  const newChat = useNewChat();
  const { t } = useI18n();

  const doc = useQuery({
    queryKey: queryKeys.document(documentId),
    queryFn: async () => unwrap(await getDocumentAction(documentId)),
    refetchInterval: (q) => (q.state.data?.status === "PROCESSING" ? 2000 : false),
    retry: (count, error) => !(error instanceof ActionError && error.code === "DOCUMENT_NOT_FOUND") && count < 1,
  });

  if (doc.isPending) {
    return (
      <Shell>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </Shell>
    );
  }
  if (doc.isError) {
    const notFound = doc.error instanceof ActionError && doc.error.code === "DOCUMENT_NOT_FOUND";
    return (
      <Shell>
        <ErrorState
          title={notFound ? "Document not found" : "Could not load the document"}
          message={errorMessage(doc.error)}
          onRetry={notFound ? undefined : () => void doc.refetch()}
        />
      </Shell>
    );
  }

  const d = doc.data;
  const busy = d.status === "PROCESSING";
  return (
    <Shell>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <h1 className="truncate text-2xl font-semibold tracking-tight" title={d.filename}>
            {d.filename}
          </h1>
          <div className="flex items-center gap-2">
            <DocumentStatusBadge status={d.status} />
            {busy ? <span className="text-sm text-muted-foreground">Extracting, chunking and embedding...</span> : null}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            onClick={() => newChat.mutate({ documentId: d.id })}
            disabled={d.status !== "READY" || newChat.isPending}
            title={d.status === "READY" ? undefined : "Only Ready documents can be searched."}
          >
            {newChat.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <MessageSquarePlus aria-hidden />}
            {t("docs.chatWith")}
          </Button>
          <Button variant="outline" onClick={() => reprocess.mutate(d.id)} disabled={busy || reprocess.isPending}>
            {reprocess.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
            Reprocess
          </Button>
          <Button variant="destructive" onClick={() => setConfirmDelete(true)} disabled={busy}>
            <Trash2 aria-hidden /> Delete
          </Button>
        </div>
      </div>

      {d.status === "FAILED" && d.error_message ? (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <p className="font-medium text-destructive">Processing failed</p>
          <p className="text-muted-foreground">{d.error_message}</p>
        </div>
      ) : null}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="text">Extracted Text</TabsTrigger>
          <TabsTrigger value="chunks">Chunks</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">
          <Overview doc={d} />
        </TabsContent>
        <TabsContent value="text">
          {tab === "text" ? <TextPreview doc={d} /> : null}
        </TabsContent>
        <TabsContent value="chunks">
          {tab === "chunks" ? <ChunkList doc={d} /> : null}
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete document?"
        description={`"${d.filename}" will be removed with its chunks, vectors and stored file.`}
        confirmLabel="Delete"
        pending={remove.isPending}
        onConfirm={() => remove.mutate(d.id)}
      />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      <Button variant="ghost" size="sm" className="w-fit" asChild>
        <Link href="/documents">
          <ArrowLeft aria-hidden /> Documents
        </Link>
      </Button>
      {children}
    </div>
  );
}

function Overview({ doc }: { doc: DocumentInfo }) {
  const rows: [string, string][] = [
    ["File size", formatBytes(doc.file_size)],
    ["Pages", doc.page_count?.toString() ?? "—"],
    ["Chunks", doc.status === "READY" ? doc.chunk_count.toString() : "—"],
    ["Embedding model", doc.embedding_model],
    ["Chunk size (estimated tokens)", doc.chunk_size.toString()],
    ["Chunk overlap (estimated tokens)", doc.chunk_overlap.toString()],
    ["Processing time", formatDuration(doc.processing_duration_ms)],
    ["SHA-256", doc.checksum],
    ["Uploaded", formatDateTime(doc.created_at)],
    ["Last updated", formatDateTime(doc.updated_at)],
  ];
  return (
    <Card>
      <CardContent>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="truncate font-mono text-sm" title={value}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function TextPreview({ doc }: { doc: DocumentInfo }) {
  const preview = useQuery({
    queryKey: queryKeys.preview(doc.id),
    queryFn: async () => unwrap(await getDocumentPreviewAction(doc.id)),
    staleTime: Infinity,
  });
  if (preview.isPending) return <Skeleton className="h-64 w-full" />;
  if (preview.isError) {
    return <ErrorState message={errorMessage(preview.error)} onRetry={() => void preview.refetch()} />;
  }
  if (!preview.data.pages.length) {
    return <EmptyState icon={FileText} title="No text" description="No extractable text was found in this PDF." />;
  }
  return (
    <div className="space-y-4">
      {preview.data.truncated ? (
        <p className="text-sm text-muted-foreground">Preview truncated. The full text is still indexed.</p>
      ) : null}
      {preview.data.pages.map((page) => (
        <section key={page.page_number} className="rounded-lg border">
          <h3 className="border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">Page {page.page_number}</h3>
          <p className="px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap">{page.text}</p>
        </section>
      ))}
    </div>
  );
}

function ChunkList({ doc }: { doc: DocumentInfo }) {
  const chunks = useInfiniteQuery({
    queryKey: [...queryKeys.chunks(doc.id, 0), doc.updated_at],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => unwrap(await getDocumentChunksAction(doc.id, pageParam, CHUNK_PAGE)),
    getNextPageParam: (last) => (last.page * last.size < last.total ? last.page + 1 : undefined),
  });
  if (chunks.isPending) return <Skeleton className="h-64 w-full" />;
  if (chunks.isError) return <ErrorState message={errorMessage(chunks.error)} onRetry={() => void chunks.refetch()} />;
  const items = chunks.data.pages.flatMap((p) => p.items);
  if (!items.length) {
    return (
      <EmptyState
        icon={Layers}
        title="No chunks"
        description={doc.status === "READY" ? "This document has no chunks." : "Chunks appear once processing succeeds."}
      />
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {chunks.data.pages[0].total} chunks. Token counts are estimated (about 4 characters per token).
      </p>
      {items.map((chunk) => (
        <article key={chunk.id} className="rounded-lg border">
          <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">#{chunk.chunk_index}</span>
            <span>Page {chunk.page_number}</span>
            <span>~{chunk.token_count} tokens (est.)</span>
            <span>{chunk.character_count} chars</span>
            <code className="ml-auto truncate font-mono">{chunk.id}</code>
          </header>
          <p className="px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap">{chunk.content}</p>
        </article>
      ))}
      {chunks.hasNextPage ? (
        <Button variant="outline" onClick={() => void chunks.fetchNextPage()} disabled={chunks.isFetchingNextPage}>
          {chunks.isFetchingNextPage ? "Loading..." : "Load more chunks"}
        </Button>
      ) : null}
    </div>
  );
}
