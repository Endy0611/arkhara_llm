"use client";

import { CircleDot, FileEdit, PowerOff } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { BotStatus } from "@/types/bot";

const CONFIG = {
  DRAFT: { icon: FileEdit, className: "border-border bg-muted text-muted-foreground" },
  PUBLISHED: { icon: CircleDot, className: "border-success/30 bg-success/10 text-success" },
  DISABLED: { icon: PowerOff, className: "border-destructive/30 bg-destructive/10 text-destructive" },
} as const;

export function BotStatusBadge({ status }: { status: BotStatus }) {
  const { t } = useI18n();
  const config = CONFIG[status];
  const Icon = config.icon;
  return (
    <Badge variant="outline" className={cn("gap-1", config.className)}>
      <Icon className="size-3" aria-hidden />
      {t(`studio.status.${status}`)}
    </Badge>
  );
}