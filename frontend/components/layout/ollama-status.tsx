"use client";

import { AlertTriangle, CheckCircle2, CircleOff, ServerCrash } from "lucide-react";
import Link from "next/link";

import { Skeleton } from "@/components/ui/skeleton";
import { useSystemStatus } from "@/hooks/use-system-status";
import { translate, useI18n, type Translate } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { SystemStatus } from "@/types/system";

type Indicator = { label: string; tone: "ok" | "warn" | "down"; icon: typeof CheckCircle2; hint: string };

const english: Translate = (key, vars) => translate("en", key, vars);

export function describeStatus(status: SystemStatus | undefined, failed: boolean, t: Translate = english): Indicator {
  if (failed || !status) {
    return { label: t("status.unreachable"), tone: "down", icon: ServerCrash, hint: t("status.unreachableHint") };
  }
  if (status.ollama.status === "DOWN") {
    return { label: t("status.offline"), tone: "down", icon: CircleOff, hint: t("status.offlineHint") };
  }
  const missing = [status.chat_model, status.embedding_model].filter((m) => m.availability === "MISSING");
  if (missing.length) {
    return {
      label: t("status.missing"),
      tone: "warn",
      icon: AlertTriangle,
      hint: t("status.install", { models: missing.map((m) => m.name).join(", ") }),
    };
  }
  return { label: t("status.ready"), tone: "ok", icon: CheckCircle2, hint: status.chat_model.name };
}

const TONE = {
  ok: "text-success",
  warn: "text-warning",
  down: "text-destructive",
} as const;

export function OllamaStatus() {
  const { data, isPending, isError } = useSystemStatus();
  const { t } = useI18n();
  if (isPending) {
    return <Skeleton data-testid="ollama-status-skeleton" className="h-9 w-full" />;
  }
  const indicator = describeStatus(data, isError, t);
  const Icon = indicator.icon;
  return (
    <Link
      href="/settings"
      className="flex items-center gap-2.5 rounded-lg border border-sidebar-border bg-background/60 px-2.5 py-2 text-sm outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:px-0"
      aria-label={`AI runtime status: ${indicator.label}. Open settings.`}
      title={indicator.label}
    >
      <span className="relative flex shrink-0">
        <Icon className={cn("size-4", TONE[indicator.tone])} aria-hidden />
        {indicator.tone === "ok" ? (
          <span className="absolute -top-0.5 -right-0.5 size-1.5 animate-glow rounded-full bg-success" aria-hidden />
        ) : null}
      </span>
      <span className="flex min-w-0 flex-col leading-tight group-data-[collapsible=icon]:hidden">
        <span className="font-medium">{indicator.label}</span>
        <span className="truncate text-xs text-muted-foreground">{indicator.hint}</span>
      </span>
    </Link>
  );
}
