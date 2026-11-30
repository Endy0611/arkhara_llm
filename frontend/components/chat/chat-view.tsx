"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileUp, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getConversationAction, getMessagesAction } from "@/actions/conversation.action";
import { listDocumentsAction } from "@/actions/document.action";
import { getSettingsAction } from "@/actions/system.action";
import { getToolsAction } from "@/actions/tools.action";
import { Composer } from "@/components/chat/composer";
import { ExportButton } from "@/components/chat/export-button";
import { MessageItem, type MessageView } from "@/components/chat/message-item";
import { AppLogoMark } from "@/components/layout/app-logo";
import { ScopeSelector } from "@/components/chat/scope-selector";
import { RetrievalInspector } from "@/components/retrieval/retrieval-inspector";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useChatStream, type ChatStreamState } from "@/hooks/use-chat-stream";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { ActionError, errorMessage, queryKeys, unwrap } from "@/lib/query";
import { readScopePreset } from "@/lib/scope-preset";
import { toast } from "@/lib/toast";
import type { ChatMessage, DocumentScope } from "@/types/conversation";

function toView(m: ChatMessage): MessageView {
  return {
    id: m.id,
    role: m.role,
    content: m.content,
    status: m.status,
    errorCode: m.error_code,
    sources: m.sources,
    model: m.model_name,
    toolCalls: m.tool_calls ?? [],
  };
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
    toolCalls: state.toolCalls,
    toolsNotice: state.toolsNotice,
  };
}

export function ChatView({ conversationId }: { conversationId: string }) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const bottomRef = useRef<HTMLDivElement>(null);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  // "Chat with this document" stores a preset; reading it in the initializers avoids an effect.
  const [scope, setScope] = useState<DocumentScope>(() => readScopePreset(conversationId)?.scope ?? "all");
  const [selected, setSelected] = useState<string[]>(() => readScopePreset(conversationId)?.ids ?? []);
  const [topK, setTopK] = useState<number | null>(null);
  const [inspect, setInspect] = useState<{ id: string; label?: number } | null>(null);

  const conversation = useQuery({
    queryKey: queryKeys.conversation(conversationId),
    queryFn: async () => unwrap(await getConversationAction(conversationId)),
    retry: false,
  });
  const messages = useQuery({
    queryKey: queryKeys.messages(conversationId),
    queryFn: async () => unwrap(await getMessagesAction(conversationId)),
    enabled: conversation.isSuccess,
  });
  const readyDocs = useQuery({
    queryKey: queryKeys.documents({ status: "READY", size: 100 }),
    queryFn: async () => unwrap(await listDocumentsAction({ status: "READY", size: 100 })),
  });
  const settings = useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => unwrap(await getSettingsAction()),
  });
  const tools = useQuery({
    queryKey: queryKeys.tools,
    queryFn: async () => unwrap(await getToolsAction()),
  });
  const toolsUsable = tools.data?.tools.some((t) => t.available) ?? false;
  const effectiveTopK = topK ?? settings.data?.top_k ?? 3;

  const resetRef = useRef<() => void>(() => undefined);
  const onFinished = useCallback(
    async (final: ChatStreamState) => {
      if (final.status === "error" && final.error) toast.error("Answer failed", final.error.message);
      await queryClient.invalidateQueries({ queryKey: queryKeys.messages(conversationId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversationsAll });
      setPendingQuestion(null);
      resetRef.current();
    },
    [conversationId, queryClient],
  );
  const stream = useChatStream({ onFinished: (s) => void onFinished(s) });
  useEffect(() => {
    resetRef.current = stream.reset;
  }, [stream.reset]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.data?.length, stream.state.content, pendingQuestion]);

  // Drop selected documents that are no longer Ready.
  const readyIds = useMemo(() => new Set(readyDocs.data?.items.map((d) => d.id) ?? []), [readyDocs.data]);
  const validSelected = selected.filter((id) => readyIds.has(id));

  const send = (question: string) => {
    if (scope === "selected" && validSelected.length === 0) {
      toast.warning("Select documents", "Choose at least one Ready document, or search all documents.");
      return;
    }
    setPendingQuestion(question);
    void stream.ask(conversationId, {
      question,
      document_scope: scope,
      document_ids: scope === "selected" ? validSelected : [],
      top_k: effectiveTopK,
    });
  };

  if (conversation.isPending) return <ChatSkeleton />;
  if (conversation.isError) {
    const missing = conversation.error instanceof ActionError && conversation.error.code === "CONVERSATION_NOT_FOUND";
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 md:py-8 lg:px-8">
        <ErrorState
          title={missing ? "Conversation not found" : "Could not load the conversation"}
          message={errorMessage(conversation.error)}
          onRetry={missing ? undefined : () => void conversation.refetch()}
        />
      </div>
    );
  }

  const noReadyDocs = readyDocs.isSuccess && readyDocs.data.items.length === 0;
  // With tools the model can still help (math, date, news) when the library is empty.
  const blocked = noReadyDocs && !toolsUsable;
  const history = messages.data ?? [];
  const regeneratingId = stream.state.regeneratingId;
  const streamingNew = stream.state.status !== "idle" && regeneratingId === null;

  return (
    <div className="flex h-[calc(100svh-3.5rem)] flex-col md:h-[calc(100svh-3.5rem-1rem)]">
      <header className="flex items-center justify-between gap-3 border-b bg-background/40 px-4 py-2.5 md:px-6">
        <h1 className="truncate text-sm font-semibold" title={conversation.data.title}>
          {conversation.data.title}
        </h1>
        <div className="flex shrink-0 items-center gap-2">
          {settings.data ? (
            <span className="rounded-full border bg-card px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
              {settings.data.chat_model}
            </span>
          ) : null}
          <ExportButton conversationId={conversationId} disabled={history.length === 0 || stream.isStreaming} />
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-6">
          {messages.isPending ? (
            <MessagesSkeleton />
          ) : messages.isError ? (
            <ErrorState message={errorMessage(messages.error)} onRetry={() => void messages.refetch()} />
          ) : history.length === 0 && !pendingQuestion ? (
            blocked ? (
              <EmptyState
                icon={FileUp}
                title={t("chat.uploadFirst")}
                description={t("chat.uploadFirstHint")}
                action={
                  <Button size="sm" asChild>
                    <Link href="/documents">{t("chat.goDocs")}</Link>
                  </Button>
                }
              />
            ) : (
              <ChatWelcome
                title={noReadyDocs ? t("chat.askAnything") : t("chat.askDocs")}
                description={
                  noReadyDocs
                    ? t("chat.askAnythingHint")
                    : toolsUsable
                      ? t("chat.askDocsToolsHint")
                      : t("chat.askDocsHint")
                }
                suggestions={suggestionsFor(noReadyDocs, toolsUsable)}
                disabled={stream.isStreaming}
                onPick={(key) => send(t(key))}
              />
            )
          ) : null}

          {history.map((m) => {
            const isRegenerating = regeneratingId === m.id && stream.state.status !== "idle";
            return (
              <MessageItem
                key={m.id}
                message={isRegenerating ? { ...streamView(stream.state), id: m.id } : toView(m)}
                streaming={isRegenerating && stream.isStreaming}
                disableActions={stream.isStreaming}
                onRegenerate={(id) => void stream.regenerate(id)}
                onInspect={(id, label) => setInspect({ id, label })}
              />
            );
          })}

          {pendingQuestion && streamingNew ? (
            <>
              <MessageItem
                message={{ id: null, role: "USER", content: pendingQuestion, status: "COMPLETE", errorCode: null, sources: [] }}
              />
              <MessageItem
                message={streamView(stream.state)}
                streaming={stream.isStreaming}
                disableActions
                onInspect={(id, label) => setInspect({ id, label })}
              />
            </>
          ) : null}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="bg-gradient-to-t from-background via-background/95 to-transparent px-4 pt-2 pb-4 md:px-6">
        <div className="mx-auto w-full max-w-3xl">
          <Composer
            onSend={send}
            onStop={() => void stream.stop()}
            streaming={stream.isStreaming}
            disabled={blocked}
            disabledReason={t("chat.disabled")}
            topK={effectiveTopK}
            onTopKChange={setTopK}
            scope={
              <ScopeSelector
                documents={readyDocs.data?.items ?? []}
                scope={scope}
                selected={validSelected}
                disabled={stream.isStreaming || noReadyDocs}
                onChange={(nextScope, ids) => {
                  setScope(nextScope);
                  setSelected(ids);
                }}
              />
            }
          />
        </div>
      </div>

      <RetrievalInspector
        messageId={inspect?.id ?? null}
        focusLabel={inspect?.label}
        onOpenChange={(open) => !open && setInspect(null)}
      />
    </div>
  );
}

function suggestionsFor(noDocs: boolean, tools: boolean): MessageKey[] {
  if (noDocs) return ["chat.suggest.math", "chat.suggest.date", "chat.suggest.docs"];
  return tools
    ? ["chat.suggest.summary", "chat.suggest.docs", "chat.suggest.math"]
    : ["chat.suggest.summary"];
}

function ChatWelcome({
  title,
  description,
  suggestions,
  disabled,
  onPick,
}: {
  title: string;
  description: string;
  suggestions: MessageKey[];
  disabled: boolean;
  onPick: (key: MessageKey) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center gap-5 py-10 text-center animate-in fade-in slide-in-from-bottom-2 duration-500 md:py-16">
      <div className="relative">
        <div className="absolute inset-0 -z-10 scale-150 rounded-full bg-primary/20 blur-2xl" aria-hidden />
        <AppLogoMark className="size-14" />
      </div>
      <div className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight md:text-2xl">{title}</h2>
        <p className="mx-auto max-w-md text-sm text-pretty text-muted-foreground">{description}</p>
      </div>
      <div className="flex w-full max-w-xl flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
        {suggestions.map((key, index) => (
          <button
            key={key}
            type="button"
            disabled={disabled}
            onClick={() => onPick(key)}
            className="group flex items-center gap-2 rounded-2xl border bg-card px-3.5 py-2.5 text-left text-sm shadow-xs transition-all outline-none hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md hover:shadow-primary/10 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 animate-in fade-in slide-in-from-bottom-1 fill-mode-both"
            style={{ animationDelay: `${150 + index * 80}ms` }}
          >
            <Sparkles className="size-4 shrink-0 text-highlight transition-transform group-hover:rotate-12" aria-hidden />
            <span>{t(key)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function MessagesSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="ml-auto h-10 w-2/3" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

function ChatSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      <Skeleton className="h-6 w-48" />
      <MessagesSkeleton />
    </div>
  );
}
