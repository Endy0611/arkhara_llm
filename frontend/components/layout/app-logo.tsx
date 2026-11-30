"use client";

import { useId } from "react";

import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** អក្ខរា mark: a document with a chat tail and an AI spark, on a blue-to-orange tile. */
export function AppLogoMark({ className }: { className?: string }) {
  const id = useId();
  const gradient = `logo-gradient-${id}`;
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--primary)" />
          <stop offset="1" stopColor="var(--highlight)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${gradient})`} />
      {/* Document with folded corner and chat tail */}
      <path
        d="M10 8.5h8l4.5 4.5v9a2 2 0 0 1-2 2H14l-3.5 2.5V24.4A2 2 0 0 1 9 22.5v-12a2 2 0 0 1 1-2Z"
        fill="white"
        fillOpacity="0.95"
      />
      <path d="M18 8.5V12a1 1 0 0 0 1 1h3.5" fill="none" stroke={`url(#${gradient})`} strokeWidth="1.4" />
      {/* Text lines */}
      <rect x="12" y="15" width="7" height="1.6" rx="0.8" fill="var(--primary)" fillOpacity="0.55" />
      <rect x="12" y="18.4" width="5" height="1.6" rx="0.8" fill="var(--primary)" fillOpacity="0.35" />
      {/* AI spark */}
      <path
        d="M23.5 4.5c.3 1.6 1 2.3 2.5 2.5-1.5.3-2.2 1-2.5 2.5-.3-1.5-1-2.2-2.5-2.5 1.5-.2 2.2-.9 2.5-2.5Z"
        fill="white"
      />
    </svg>
  );
}

export function AppLogo({ subtitle = true, className }: { subtitle?: boolean; className?: string }) {
  const { t } = useI18n();
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <AppLogoMark />
      <span className="flex min-w-0 flex-col leading-tight group-data-[collapsible=icon]:hidden">
        <span className="truncate text-sm font-semibold tracking-tight">អក្ខរា</span>
        {subtitle ? <span className="truncate text-xs text-muted-foreground">{t("app.tagline")}</span> : null}
      </span>
    </span>
  );
}
