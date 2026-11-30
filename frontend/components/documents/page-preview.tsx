"use client";

import { ExternalLink, ImageOff } from "lucide-react";
import { useState } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/lib/i18n";

export function pageImageUrl(documentId: string, page: number, chunkId?: string, zoom?: number): string {
  const params = new URLSearchParams();
  if (chunkId) params.set("chunk_id", chunkId);
  if (zoom) params.set("zoom", String(zoom));
  const qs = params.toString();
  return `/api/documents/${encodeURIComponent(documentId)}/pages/${page}${qs ? `?${qs}` : ""}`;
}

/** The real PDF page, with the cited chunk highlighted by the backend. */
export function PagePreview({
  documentId,
  documentName,
  page,
  chunkId,
}: {
  documentId: string;
  documentName: string;
  page: number;
  chunkId?: string;
}) {
  const { t } = useI18n();
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const src = pageImageUrl(documentId, page, chunkId, 1.6);
  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-xl border bg-muted/30">
        {state === "loading" ? <Skeleton className="h-72 w-full rounded-none" /> : null}
        {state === "failed" ? (
          <p role="alert" className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <ImageOff className="size-4 shrink-0" aria-hidden /> {t("inspector.pageFailed")}
          </p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- dynamic PNG from our own route handler; next/image cannot optimise it
          <img
            src={src}
            alt={t("inspector.pageAlt", { page, name: documentName })}
            onLoad={() => setState("ready")}
            onError={() => setState("failed")}
            className={state === "ready" ? "block h-auto w-full" : "sr-only"}
          />
        )}
      </div>
      <a
        href={pageImageUrl(documentId, page, chunkId, 2.5)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ExternalLink className="size-3.5" aria-hidden /> {t("inspector.openLarger")}
      </a>
    </div>
  );
}