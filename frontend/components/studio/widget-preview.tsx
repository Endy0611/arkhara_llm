"use client";

import { MessageCircle, Send, X } from "lucide-react";

import { HEX_COLOR } from "@/lib/bot-validation";
import { readableTextColor } from "@/lib/bot-utils";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { BotTheme } from "@/types/bot";

/** Used while the typed colour is not a valid `#rrggbb`, so the preview never breaks. */
export const FALLBACK_COLOR = "#2563eb";

interface Props {
  theme: BotTheme;
  welcomeMessage: string;
  suggestedQuestions: string[];
  showSources: boolean;
}

/**
 * A static, network-free picture of the public widget: the closed bubble and the open panel,
 * drawn with the same colour, position, title and label the visitor will see.
 */
export function WidgetPreview({ theme, welcomeMessage, suggestedQuestions, showSources }: Props) {
  const { t } = useI18n();
  const color = HEX_COLOR.test(theme.primary_color) ? theme.primary_color : FALLBACK_COLOR;
  const onColor = readableTextColor(color);
  const right = theme.position === "bottom-right";
  const suggestions = suggestedQuestions.map((q) => q.trim()).filter(Boolean);

  return (
    <div
      role="group"
      aria-label={t("studio.preview.label")}
      data-testid="widget-preview"
      className="relative flex min-h-[30rem] overflow-hidden rounded-2xl border bg-gradient-to-br from-muted/70 to-muted/20 p-3"
    >
      {/* A stand-in for the customer's page. */}
      <div className="absolute inset-x-4 top-4 space-y-2.5" aria-hidden>
        <div className="h-3 w-1/3 rounded bg-foreground/10" />
        <div className="h-2.5 w-3/4 rounded bg-foreground/[0.06]" />
        <div className="h-2.5 w-2/3 rounded bg-foreground/[0.06]" />
        <div className="h-2.5 w-1/2 rounded bg-foreground/[0.06]" />
      </div>

      <div className={cn("relative mt-auto flex w-full flex-col gap-3", right ? "items-end" : "items-start")}>
        <div
          data-testid="preview-panel"
          className="flex w-[min(20rem,100%)] flex-col overflow-hidden rounded-2xl border bg-card shadow-xl animate-in fade-in zoom-in-95 duration-300"
        >
          <div
            data-testid="preview-header"
            className="flex items-center justify-between gap-2 px-4 py-3"
            style={{ backgroundColor: color, color: onColor }}
          >
            <span className="min-w-0 truncate text-sm font-semibold">{theme.title || " "}</span>
            <X className="size-4 shrink-0 opacity-80" aria-hidden />
          </div>
          <div className="space-y-2.5 px-3 py-3 text-[13px]">
            <p className="max-w-[85%] rounded-2xl rounded-tl-md bg-muted px-3 py-2">
              {welcomeMessage.trim() || <span className="text-muted-foreground italic">{t("studio.preview.welcomeFallback")}</span>}
            </p>
            {suggestions.length ? (
              <div className="flex flex-wrap gap-1.5" data-testid="preview-suggestions">
                {suggestions.map((question, index) => (
                  <span
                    key={index}
                    className="rounded-full border px-2.5 py-1 text-xs"
                    style={{ borderColor: color, color }}
                  >
                    {question}
                  </span>
                ))}
              </div>
            ) : null}
            <p
              className="ml-auto max-w-[85%] rounded-2xl rounded-tr-md px-3 py-2"
              style={{ backgroundColor: color, color: onColor }}
              data-testid="preview-visitor-message"
            >
              {t("studio.preview.sampleQuestion")}
            </p>
            <div className="max-w-[85%] space-y-1.5">
              <p className="rounded-2xl rounded-tl-md bg-muted px-3 py-2">{t("studio.preview.sampleAnswer")}</p>
              {showSources ? (
                <span className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] text-muted-foreground" data-testid="preview-source">
                  <span className="font-mono font-semibold" style={{ color }}>
                    1
                  </span>
                  handbook.pdf · p. 3
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2 border-t px-3 py-2.5">
            <span className="flex-1 rounded-full border bg-background px-3 py-1.5 text-xs text-muted-foreground">
              {t("studio.preview.input")}
            </span>
            <span
              className="flex size-7 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: color, color: onColor }}
              aria-hidden
            >
              <Send className="size-3.5" />
            </span>
          </div>
        </div>

        <div
          data-testid="preview-launcher"
          className="flex h-12 items-center gap-2 rounded-full px-4 shadow-lg"
          style={{ backgroundColor: color, color: onColor }}
        >
          <MessageCircle className="size-5" aria-hidden />
          {theme.launcher_label?.trim() ? <span className="text-sm font-medium">{theme.launcher_label.trim()}</span> : null}
        </div>
      </div>
    </div>
  );
}