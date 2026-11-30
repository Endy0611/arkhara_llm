"use client";

import { ArrowUp, Square } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import { LIMITS } from "@/lib/limits";
import { cn } from "@/lib/utils";

interface Props {
  onSend: (question: string) => void;
  onStop: () => void;
  streaming: boolean;
  disabled: boolean;
  disabledReason?: string;
  topK: number;
  onTopKChange: (value: number) => void;
  scope: ReactNode;
}

const TOP_K_OPTIONS = Array.from({ length: LIMITS.topK.max }, (_, i) => i + 1);

export function Composer({ onSend, onStop, streaming, disabled, disabledReason, topK, onTopKChange, scope }: Props) {
  const [value, setValue] = useState("");
  const { t } = useI18n();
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
      className={cn(
        "group/composer relative rounded-3xl border bg-card p-2.5 shadow-sm transition-[box-shadow,border-color] duration-300",
        "focus-within:border-primary/40 focus-within:shadow-lg focus-within:shadow-primary/10",
        streaming && "border-primary/30",
      )}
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
        placeholder={disabled && disabledReason ? disabledReason : t("chat.placeholder")}
        maxLength={LIMITS.questionMax}
        disabled={disabled}
        rows={2}
        aria-label="Question"
        className="max-h-48 min-h-14 resize-none border-0 bg-transparent px-3 text-[15px] shadow-none focus-visible:ring-0 dark:bg-transparent"
      />
      <div className="flex flex-wrap items-center gap-2 px-1 pt-1">
        {scope}
        <Select value={String(topK)} onValueChange={(v) => onTopKChange(Number(v))} disabled={streaming}>
          <SelectTrigger size="sm" className="w-auto rounded-full" aria-label="Top-K chunks to retrieve">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TOP_K_OPTIONS.map((k) => (
              <SelectItem key={k} value={String(k)}>
                Top-K {k}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="ml-auto hidden text-xs text-muted-foreground lg:inline">{t("chat.hint")}</span>
        {streaming ? (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            onClick={onStop}
            aria-label={t("chat.stop")}
            className="ml-auto rounded-full lg:ml-0"
          >
            <Square className="size-3.5 fill-current" aria-hidden />
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            disabled={!canSend}
            aria-label={t("chat.send")}
            className="ml-auto rounded-full shadow-sm shadow-primary/30 transition-transform active:scale-95 lg:ml-0"
          >
            <ArrowUp aria-hidden />
          </Button>
        )}
      </div>
    </form>
  );
}
