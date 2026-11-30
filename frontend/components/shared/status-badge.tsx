"use client";

import { CheckCircle2, Loader2, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { DocumentStatus } from "@/types/document";

const CONFIG = {
  READY: { label: "Ready", icon: CheckCircle2, className: "border-success/30 bg-success/10 text-success" },
  PROCESSING: { label: "Processing", icon: Loader2, className: "border-warning/30 bg-warning/10 text-warning" },
  FAILED: { label: "Failed", icon: XCircle, className: "border-destructive/30 bg-destructive/10 text-destructive" },
} as const;

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  const config = CONFIG[status];
  const { t } = useI18n();
  const Icon = config.icon;
  return (
    <Badge variant="outline" className={cn("gap-1", config.className)}>
      <Icon className={cn("size-3", status === "PROCESSING" && "animate-spin")} aria-hidden />
      {t(`doc.status.${status}`)}
    </Badge>
  );
}
