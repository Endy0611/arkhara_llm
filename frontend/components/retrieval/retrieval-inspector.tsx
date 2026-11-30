"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, FileSearch, SearchX } from "lucide-react";
import { useState } from "react";

import { getRetrievalAction } from "@/actions/retrieval.action";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { PagePreview } from "@/components/documents/page-preview";
import { formatDistance, formatDuration } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { errorMessage, queryKeys, unwrap } from "@/lib/query";
import { cn } from "@/lib/utils";
import type { MatchType, RetrievedChunk } from "@/types/conversation";

interface Props {
  messageId: string | null;
  focusLabel?: number;
  onOpenChange: (open: boolean) => void;
}

export function RetrievalInspector({ messageId, focusLabel, onOpenChange }: Props) {
  return (
    <Sheet open={messageId !== null} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-xl">
        <SheetHeader className="border-b">
          <SheetTitle>Retrieval Inspector</SheetTitle>
          <SheetDescription>The exact chunks that were placed in the model&apos;s context for this answer.</SheetDescription>
        </SheetHeader>
        {messageId ? <InspectorBody key={messageId} messageId={messageId} focusLabel={focusLabel} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function InspectorBody({ messageId, focusLabel }: { messageId: string; focusLabel?: number }) {
  const query = useQuery({
    queryKey: queryKeys.retrieval(messageId),
    queryFn: async () => unwrap(await getRetrievalAction(messageId)),
  });
  if (query.isPending) {
    return (
      <div className="space-y-3 p-4" data-testid="inspector-skeleton">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="p-4">
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </div>
    );
  }
  const r = query.data;
  const info: [string, string][] = [
    ["Embedding model", r.embedding_model ?? "—"],
    ["Top-K", r.top_k?.toString() ?? "—"],
    ["Chunks used", r.retrieved_count.toString()],
    ["Retrieval time", formatDuration(r.retrieval_duration_ms)],
    ["Metric", "Cosine distance"],
    ["Scope", r.document_scope === "selected" ? `${r.document_ids.length} selected` : "All ready documents"],
  ];
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="space-y-5 p-4">
        <section className="space-y-3">
          <div>
            <p className="text-xs text-muted-foreground">Question</p>
            <p className="text-sm font-medium">{r.question || "—"}</p>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
            {info.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-mono text-xs">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">{r.distance_note}</p>
        </section>

        {r.chunks.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No chunks retrieved"
            description="No relevant chunks were found, or the source documents were deleted afterwards. The model was not given any document context."
          />
        ) : (
          <ol className="space-y-3" aria-label="Retrieved chunks">
            {r.chunks.map((chunk) => (
              <ChunkCard key={chunk.label} chunk={chunk} defaultOpen={focusLabel === chunk.label} highlighted={focusLabel === chunk.label} />
            ))}
          </ol>
        )}
      </div>
    </ScrollArea>
  );
}

const MATCH: Record<MatchType, { label: string; title: string; className: string }> = {
  vector: { label: "Meaning match", title: "Found by vector (semantic) search", className: "border-primary/30 text-primary" },
  keyword: {
    label: "Keyword match",
    title: "Found by keyword search; distance computed from its stored embedding",
    className: "border-highlight/40 text-highlight-foreground",
  },
  both: {
    label: "Meaning + keyword",
    title: "Found by both vector and keyword search",
    className: "border-success/40 text-success",
  },
};

export function MatchBadge({ match }: { match: MatchType }) {
  const config = MATCH[match];
  return (
    <Badge variant="outline" className={config.className} title={config.title}>
      {config.label}
    </Badge>
  );
}

function ChunkCard({ chunk, defaultOpen, highlighted }: { chunk: RetrievedChunk; defaultOpen: boolean; highlighted: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [showPage, setShowPage] = useState(false);
  const { t } = useI18n();
  return (
    <li className={cn("rounded-lg border", highlighted && "border-primary ring-1 ring-primary/40")}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="space-y-1.5 p-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="secondary" className="font-mono">
              Rank {chunk.rank}
            </Badge>
            <Badge variant="outline" className="font-mono">
              SOURCE {chunk.label}
            </Badge>
            {chunk.cited ? (
              <Badge variant="outline" className="border-primary/40 text-primary">
                Cited
              </Badge>
            ) : null}
            {chunk.match_type ? <MatchBadge match={chunk.match_type} /> : null}
          </div>
          <p className="truncate text-sm font-medium" title={chunk.document_name}>
            {chunk.document_name}
          </p>
          <div className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
            <span>Page {chunk.page_number}</span>
            <span>
              Cosine distance: <span className="font-mono text-foreground">{formatDistance(chunk.cosine_distance)}</span>
            </span>
            <span className="truncate font-mono">{chunk.chunk_id}</span>
          </div>
          <p className={cn("text-sm text-muted-foreground whitespace-pre-wrap", !open && "line-clamp-3")}>
            &ldquo;{chunk.content}&rdquo;
          </p>
          <CollapsibleTrigger className="flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
            {open ? "Collapse" : "Show full chunk"}
          </CollapsibleTrigger>
          <CollapsibleContent />
          <button
            type="button"
            onClick={() => setShowPage((v) => !v)}
            aria-expanded={showPage}
            className="flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <FileSearch className="size-3.5" aria-hidden />
            {showPage ? t("inspector.hidePage") : t("inspector.viewPage")}
          </button>
          {showPage ? (
            <PagePreview
              documentId={chunk.document_id}
              documentName={chunk.document_name}
              page={chunk.page_number}
              chunkId={chunk.chunk_id}
            />
          ) : null}
        </div>
      </Collapsible>
    </li>
  );
}
