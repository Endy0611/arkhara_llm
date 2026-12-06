"use client";

import { ArrowUp, FlaskConical, Info, RotateCcw, Sparkles, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { MessageItem, type MessageView } from "@/components/chat/message-item";
import { RetrievalInspector } from "@/components/retrieval/retrieval-inspector";
import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useChatStream, type ChatStreamState } from "@/hooks/use-chat-stream";
import { useI18n } from "@/lib/i18n";
import { LIMITS } from "@/lib/limits";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { Bot } from "@/types/bot";

interface Turn {
  key: string;
  user: MessageView;
  assistant: MessageView;
}

function streamView(state: ChatStreamState): MessageView {
  return {
    id: state.messageId,
    role: "ASSISTANT",
    content: state.content,
    status: state.status === "error" ? "FAILED" : state.status === "cancelled" ? "CANCELLED" : "GENERATING",
    errorCode: state.error?.code ?? null,
    errorMessage: state.error?.message ?? null,
    sources: state.sources,
    toolCalls: [],
  };
}

function finishedView(state: ChatStreamState): MessageView {
  return {
    ...streamView(state),
    status: state.status === "error" ? "FAILED" : state.status === "cancelled" ? "CANCELLED" : "COMPLETE",
  };
}

/**
 * Real chat with the bot through the playground route handler. The transcript is kept in memory:
 * playground chats are not listed anywhere else, and a new conversation simply starts over.
 */
export function PlaygroundTab({ bot, unsavedChanges }: { bot: Bot; unsavedChanges: boolean }) {
  const { t } = useI18n();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [inspect, setInspect] = useState<{ id: string; label?: number } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const pendingRef = useRef<string | null>(null);
  const resetRef = useRef<() => void>(() => undefined);

  const onFinished = useCallback(
    (final: ChatStreamState) => {
      const question = pendingRef.current;
      pendingRef.current = null;
      if (final.status === "error" && final.error) toast.error(t("studio.play.failed"), final.error.message);
      if (question !== null) {
        setTurns((prev) => [
          ...prev,
          {
            key: final.messageId ?? `turn-${prev.length}`,
            user: { id: null, role: "USER", content: question, status: "COMPLETE", errorCode: null, sources: [] },
            assistant: finishedView(final),
          },
        ]);
      }
      if (final.conversationId) setConversationId(final.conversationId);
      setPending(null);
      resetRef.current();
    },
    [t],
  );
  const stream = useChatStream({ onFinished });
  useEffect(() => {
    resetRef.current = stream.reset;
  }, [stream.reset]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, stream.state.content, pending]);

  const noDocs = bot.document_ids.length === 0;

  const send = (question: string) => {
    pendingRef.current = question;
    setPending(question);
    void stream.post(`/api/bots/${encodeURIComponent(bot.id)}/playground`, {
      question,
      ...(conversationId ? { conversation_id: conversationId } : {}),
    });
  };

  const startOver = () => {
    stream.reset();
    setTurns([]);
    setPending(null);
    setConversationId(null);
    pendingRef.current = null;
  };

  const suggestions = bot.suggested_questions.filter((q) => q.trim());
  const isEmpty = turns.length === 0 && pending === null;

  return (
    <Card className="shadow-xs">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <FlaskConical className="size-4 text-primary" aria-hidden /> {t("studio.play.title")}
          </CardTitle>
          <CardDescription>{t("studio.play.subtitle")}</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={startOver} disabled={stream.isStreaming || (isEmpty && !conversationId)}>
          <RotateCcw aria-hidden /> {t("studio.play.new")}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {noDocs ? (
          <p role="status" className="flex items-start gap-2 rounded-xl bg-highlight/10 px-3 py-2 text-sm text-highlight-foreground">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> {t("studio.play.noDocs")}
          </p>
        ) : null}
        {unsavedChanges ? (
          <p role="status" className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> {t("studio.play.unsaved")}
          </p>
        ) : null}

        <div className="flex h-[min(36rem,70svh)] flex-col overflow-hidden rounded-2xl border bg-background/50">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="flex flex-col gap-6 p-4">
              {isEmpty ? (
                <div className="space-y-4">
                  {bot.welcome_message.trim() ? (
                    <p className="max-w-[85%] rounded-2xl rounded-tl-md bg-muted px-3.5 py-2.5 text-sm">{bot.welcome_message}</p>
                  ) : (
                    <EmptyState icon={FlaskConical} title={t("studio.play.empty")} description={t("studio.play.emptyHint")} />
                  )}
                  {suggestions.length ? (
                    <div className="flex flex-wrap gap-2">
                      {suggestions.map((question) => (
                        <button
                          key={question}
                          type="button"
                          disabled={noDocs || stream.isStreaming}
                          onClick={() => send(question)}
                          className="flex items-center gap-2 rounded-2xl border bg-card px-3 py-2 text-left text-sm shadow-xs transition-all outline-none hover:-translate-y-0.5 hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
                        >
                          <Sparkles className="size-4 shrink-0 text-highlight" aria-hidden />
                          {question}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {turns.map((turn) => (
                <div key={turn.key} className="flex flex-col gap-6">
                  <MessageItem message={turn.user} />
                  <MessageItem
                    message={turn.assistant}
                    hideRegenerate
                    onInspect={(id, label) => setInspect({ id, label })}
                  />
                </div>
              ))}

              {pending !== null ? (
                <>
                  <MessageItem message={{ id: null, role: "USER", content: pending, status: "COMPLETE", errorCode: null, sources: [] }} />
                  <MessageItem
                    message={streamView(stream.state)}
                    streaming={stream.isStreaming}
                    hideRegenerate
                    disableActions
                    onInspect={(id, label) => setInspect({ id, label })}
                  />
                </>
              ) : null}
              <div ref={bottomRef} />
            </div>
          </div>

          <PlaygroundInput
            onSend={send}
            onStop={() => void stream.stop()}
            streaming={stream.isStreaming}
            disabled={noDocs}
          />
        </div>
      </CardContent>

      <RetrievalInspector
        messageId={inspect?.id ?? null}
        focusLabel={inspect?.label}
        onOpenChange={(open) => !open && setInspect(null)}
      />
    </Card>
  );
}

function PlaygroundInput({
  onSend,
  onStop,
  streaming,
  disabled,
}: {
  onSend: (question: string) => void;
  onStop: () => void;
  streaming: boolean;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const canSend = !disabled && !streaming && value.trim().length > 0;
  const submit = () => {
    if (!canSend) return;
    onSend(value.trim());
    setValue("");
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className={cn("flex items-end gap-2 border-t bg-card p-2.5 transition-colors", streaming && "bg-primary/[0.03]")}
    >
      <Textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={t("studio.play.placeholder")}
        aria-label={t("studio.play.placeholder")}
        maxLength={LIMITS.questionMax}
        disabled={disabled}
        rows={1}
        className="max-h-32 min-h-10 resize-none border-0 bg-transparent px-2 shadow-none focus-visible:ring-0 dark:bg-transparent"
      />
      {streaming ? (
        <Button type="button" size="icon" variant="secondary" onClick={onStop} aria-label={t("chat.stop")} className="rounded-full">
          <Square className="size-3.5 fill-current" aria-hidden />
        </Button>
      ) : (
        <Button type="submit" size="icon" disabled={!canSend} aria-label={t("chat.send")} className="rounded-full">
          <ArrowUp aria-hidden />
        </Button>
      )}
    </form>
  );
}