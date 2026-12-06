"use client";

import { AlertCircle, Ban, Info, Loader2, RefreshCw, ScanSearch, User } from "lucide-react";

import { AppLogoMark } from "@/components/layout/app-logo";

import { Markdown } from "@/components/chat/markdown";
import { ToolCallList } from "@/components/chat/tool-calls";
import { CopyButton } from "@/components/shared/copy-button";
import { Button } from "@/components/ui/button";
import { formatDistance } from "@/lib/format";
import { readableMessage } from "@/lib/error-messages";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { MessageSource, MessageStatus, ToolCall } from "@/types/conversation";

export interface MessageView {
  id: string | null;
  role: "USER" | "ASSISTANT";
  content: string;
  status: MessageStatus;
  errorCode: string | null;
  errorMessage?: string | null;
  sources: MessageSource[];
  model?: string | null;
  toolCalls?: ToolCall[];
  toolsNotice?: string | null;
}

interface Props {
  message: MessageView;
  streaming?: boolean;
  disableActions?: boolean;
  onRegenerate?: (id: string) => void;
  /** Hide the Regenerate button (the Studio playground has no regenerate route). */
  hideRegenerate?: boolean;
  onInspect?: (id: string, label?: number) => void;
}

export function MessageItem({
  message,
  streaming = false,
  disableActions = false,
  onRegenerate,
  hideRegenerate = false,
  onInspect,
}: Props) {
  const { t } = useI18n();
  if (message.role === "USER") {
    return (
      <div className="flex justify-end gap-3">
        <div className="max-w-[85%] rounded-2xl rounded-tr-md bg-primary/12 px-4 py-2.5 text-sm whitespace-pre-wrap ring-1 ring-primary/10 animate-in fade-in slide-in-from-bottom-1">
          {message.content}
        </div>
        <div className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted" aria-hidden>
          <User className="size-4" />
        </div>
      </div>
    );
  }

  const labels = new Set(message.sources.map((s) => s.label));
  const id = message.id;
  return (
    <div className="flex gap-3">
      <AppLogoMark className="mt-0.5 size-7" />
      <div className="min-w-0 flex-1 space-y-2.5">
        {message.toolsNotice ? (
          <p className="flex items-start gap-1.5 rounded-lg bg-highlight/10 px-2.5 py-1.5 text-xs text-highlight-foreground">
            <Info className="mt-px size-3.5 shrink-0" aria-hidden /> {message.toolsNotice}
          </p>
        ) : null}
        <ToolCallList calls={message.toolCalls ?? []} />
        {message.content ? (
          <Markdown content={message.content} validLabels={labels} onCitation={(label) => id && onInspect?.(id, label)} />
        ) : streaming ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {message.toolCalls?.some((c) => c.status === "running") ? t("chat.usingTools") : t("chat.thinking")}
          </p>
        ) : null}
        {streaming && message.content ? (
          <span className="inline-block h-4 w-1.5 animate-pulse bg-primary align-middle" aria-hidden />
        ) : null}

        <StatusNote message={message} streaming={streaming} />

        {message.sources.length ? (
          <div className="flex flex-wrap gap-1.5" aria-label="Sources">
            {message.sources.map((source) => (
              <button
                key={source.label}
                type="button"
                onClick={() => id && onInspect?.(id, source.label)}
                disabled={!id}
                className={cn(
                  "flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-left text-xs transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  source.cited ? "border-primary/40" : "border-border text-muted-foreground",
                )}
                title={`Cosine distance ${formatDistance(source.cosine_distance)} (lower is closer)${source.cited ? "" : " · not cited in the answer"}`}
              >
                <span className="font-mono font-semibold text-primary">{source.label}</span>
                <span className="truncate">{source.document_name}</span>
                <span className="shrink-0 text-muted-foreground">p. {source.page_number}</span>
              </button>
            ))}
          </div>
        ) : null}

        {!streaming && id ? (
          <div className="flex flex-wrap items-center gap-1">
            {message.content ? <CopyButton text={message.content} label={t("chat.copy")} toastTitle="Answer copied" /> : null}
            {hideRegenerate ? null : (
              <Button variant="ghost" size="sm" onClick={() => onRegenerate?.(id)} disabled={disableActions}>
                <RefreshCw aria-hidden /> {t("chat.regenerate")}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => onInspect?.(id)}>
              <ScanSearch aria-hidden /> {t("chat.inspect")}
            </Button>
            {message.model ? <span className="ml-auto text-xs text-muted-foreground">{message.model}</span> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function StatusNote({ message, streaming }: { message: MessageView; streaming: boolean }) {
  const { t } = useI18n();
  if (streaming) return null;
  if (message.status === "CANCELLED") {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Ban className="size-3.5" aria-hidden /> {t("chat.stopped")}
      </p>
    );
  }
  if (message.status === "FAILED") {
    return (
      <p role="alert" className="flex items-center gap-1.5 text-xs text-destructive">
        <AlertCircle className="size-3.5" aria-hidden />
        {message.errorMessage ?? readableMessage(message.errorCode ?? "GENERATION_FAILED")}
      </p>
    );
  }
  if (message.status === "GENERATING") {
    return <p className="text-xs text-muted-foreground">This answer is still being generated.</p>;
  }
  return null;
}
