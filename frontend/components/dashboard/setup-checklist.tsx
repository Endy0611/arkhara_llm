"use client";

import { CheckCircle2, Circle, FileText, Loader2, MessageSquarePlus, RotateCw, Sparkles, Upload } from "lucide-react";
import Link from "next/link";

import { CopyButton } from "@/components/shared/copy-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useNewChat } from "@/hooks/use-new-chat";
import { useSampleDocument } from "@/hooks/use-sample-document";
import { useSystemStatus } from "@/hooks/use-system-status";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { DocumentCounts } from "@/types/document";
import type { SystemStatus } from "@/types/system";

export interface SetupStep {
  id: "ollama" | "chatModel" | "embedModel" | "document" | "chat";
  title: MessageKey;
  done: boolean;
}

/** Pure: which first-run steps are complete. Exported for tests. */
export function computeSetupSteps(
  status: SystemStatus | undefined,
  counts: DocumentCounts | undefined,
  conversationTotal: number | undefined,
): SetupStep[] {
  return [
    { id: "ollama", title: "setup.ollama", done: status?.ollama.status === "UP" },
    { id: "chatModel", title: "setup.chatModel", done: status?.chat_model.availability === "AVAILABLE" },
    { id: "embedModel", title: "setup.embedModel", done: status?.embedding_model.availability === "AVAILABLE" },
    { id: "document", title: "setup.document", done: (counts?.ready ?? 0) > 0 },
    { id: "chat", title: "setup.chat", done: (conversationTotal ?? 0) > 0 },
  ];
}

export function SetupChecklist({
  counts,
  conversationTotal,
}: {
  counts: DocumentCounts | undefined;
  conversationTotal: number | undefined;
}) {
  const { t } = useI18n();
  const status = useSystemStatus();
  const sample = useSampleDocument();
  const newChat = useNewChat();

  // Wait for real data: showing "nothing is set up" while loading would flash a wrong checklist.
  if (status.isPending || counts === undefined || conversationTotal === undefined) return null;

  const steps = computeSetupSteps(status.data, counts, conversationTotal);
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const firstOpen = steps.find((s) => !s.done)?.id;
  const data = status.data;

  return (
    <Card className="shadow-xs" data-testid="setup-checklist">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-highlight" aria-hidden /> {t("setup.title")}
          </CardTitle>
          <span className="text-xs text-muted-foreground">{t("setup.progress", { done, total: steps.length })}</span>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={done}
        >
          <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
      </CardHeader>
      <CardContent>
        <ol className="space-y-2">
          {steps.map((step) => {
            const active = step.id === firstOpen;
            const install =
              step.id === "chatModel"
                ? data?.chat_model.install_command
                : step.id === "embedModel"
                  ? data?.embedding_model.install_command
                  : null;
            return (
              <li
                key={step.id}
                className={cn(
                  "rounded-xl border px-3 py-2.5 transition-colors",
                  step.done ? "bg-muted/30" : active ? "border-primary/40 bg-primary/[0.04]" : "opacity-70",
                )}
              >
                <div className="flex items-center gap-2.5 text-sm">
                  {step.done ? (
                    <CheckCircle2 className="size-4 shrink-0 animate-pop text-success" aria-hidden />
                  ) : (
                    <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  )}
                  <span className={cn("font-medium", step.done && "text-muted-foreground line-through decoration-1")}>
                    {t(step.title)}
                  </span>
                </div>
                {!step.done && active ? (
                  <div className="mt-2 space-y-2 pl-6.5 text-sm">
                    {step.id === "ollama" ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="rounded-md bg-background px-2 py-1 font-mono text-xs">{t("setup.ollamaFix")}</code>
                        <Button size="sm" variant="outline" onClick={() => void status.refetch()} disabled={status.isFetching}>
                          {status.isFetching ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCw aria-hidden />}
                          {t("setup.recheck")}
                        </Button>
                      </div>
                    ) : null}
                    {install ? (
                      <div className="flex flex-wrap items-center gap-2 rounded-md bg-background px-2 py-1">
                        <code className="font-mono text-xs">{install}</code>
                        <CopyButton text={install} label="Copy" toastTitle="Command copied" />
                      </div>
                    ) : null}
                    {step.id === "document" ? (
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" onClick={() => sample.mutate()} disabled={sample.isPending}>
                          {sample.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <FileText aria-hidden />}
                          {t("setup.sample")}
                        </Button>
                        <Button size="sm" variant="outline" asChild>
                          <Link href="/documents">
                            <Upload aria-hidden /> {t("dash.upload")}
                          </Link>
                        </Button>
                      </div>
                    ) : null}
                    {step.id === "chat" ? (
                      <Button size="sm" onClick={() => newChat.mutate(undefined)} disabled={newChat.isPending}>
                        {newChat.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <MessageSquarePlus aria-hidden />}
                        {t("setup.startChat")}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}