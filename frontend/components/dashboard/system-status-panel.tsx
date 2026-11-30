"use client";

import { CheckCircle2, CircleHelp, XCircle } from "lucide-react";

import { CopyButton } from "@/components/shared/copy-button";
import { ErrorState } from "@/components/shared/states";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useSystemStatus } from "@/hooks/use-system-status";
import { errorMessage } from "@/lib/query";
import { cn } from "@/lib/utils";
import type { ModelAvailability, SystemStatus } from "@/types/system";

type Tone = "ok" | "down" | "unknown";

interface Row {
  label: string;
  tone: Tone;
  text: string;
  message: string | null;
}

const ICONS = { ok: CheckCircle2, down: XCircle, unknown: CircleHelp } as const;
const COLORS = { ok: "text-success", down: "text-destructive", unknown: "text-muted-foreground" } as const;

function modelRow(label: string, name: string, availability: ModelAvailability): Row {
  if (availability === "AVAILABLE") return { label, tone: "ok", text: "Installed", message: name };
  if (availability === "MISSING") return { label, tone: "down", text: "Missing", message: name };
  return { label, tone: "unknown", text: "Unknown", message: `${name} (Ollama offline)` };
}

export function buildRows(status: SystemStatus): Row[] {
  const component = (label: string, c: { status: "UP" | "DOWN"; message?: string | null }): Row => ({
    label,
    tone: c.status === "UP" ? "ok" : "down",
    text: c.status === "UP" ? "Online" : "Offline",
    message: c.message ?? null,
  });
  return [
    component("API", status.api),
    component("SQLite", status.sqlite),
    component("ChromaDB", status.chroma),
    component("Storage", status.storage),
    component("Ollama", status.ollama),
    modelRow("Chat model", status.chat_model.name, status.chat_model.availability),
    modelRow("Embedding model", status.embedding_model.name, status.embedding_model.availability),
  ];
}

export function SystemStatusPanel() {
  const { data, isPending, isError, error, refetch, isFetching } = useSystemStatus();
  return (
    <Card>
      <CardHeader>
        <CardTitle>System status</CardTitle>
        <CardDescription>Everything runs locally. Status refreshes every 30 seconds.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isPending ? (
          <div className="space-y-2" data-testid="status-skeleton">
            {Array.from({ length: 7 }, (_, i) => (
              <Skeleton key={i} className="h-6 w-full" />
            ))}
          </div>
        ) : isError ? (
          <ErrorState
            title="Status unavailable"
            message={errorMessage(error)}
            onRetry={() => void refetch()}
          />
        ) : (
          <>
            <ul className="divide-y" aria-busy={isFetching}>
              {buildRows(data).map((row) => {
                const Icon = ICONS[row.tone];
                return (
                  <li key={row.label} className="flex items-center justify-between gap-4 py-2 text-sm">
                    <span className="font-medium">{row.label}</span>
                    <span className="flex min-w-0 items-center gap-2 text-right">
                      {row.message ? (
                        <span className="truncate text-xs text-muted-foreground" title={row.message}>
                          {row.message}
                        </span>
                      ) : null}
                      <span className={cn("flex shrink-0 items-center gap-1", COLORS[row.tone])}>
                        <Icon className="size-4" aria-hidden />
                        {row.text}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <InstallHelp status={data} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function InstallHelp({ status }: { status: SystemStatus }) {
  const commands = [status.chat_model.install_command, status.embedding_model.install_command].filter(
    (c): c is string => Boolean(c),
  );
  if (!commands.length && status.ollama.status === "UP") return null;
  return (
    <div className="space-y-3 rounded-lg border bg-muted/40 p-4 text-sm">
      {status.ollama.status === "DOWN" ? (
        <p>Start Ollama on the host, then click Retry.</p>
      ) : null}
      {commands.length ? (
        <>
          <p className="font-medium">Install required models</p>
          <p className="text-muted-foreground">
            Models are never downloaded automatically. Run these commands in a terminal on this machine:
          </p>
          <ul className="space-y-2">
            {commands.map((command) => (
              <li key={command} className="flex items-center justify-between gap-2 rounded-md bg-background px-3 py-1.5">
                <code className="font-mono text-xs">{command}</code>
                <CopyButton text={command} label="Copy" toastTitle="Command copied" />
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
