"use client";

import { Calculator, CalendarClock, ChevronDown, Globe, Library, Loader2, Newspaper, Plug, Wrench, XCircle } from "lucide-react";
import { useState } from "react";

import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { ToolCall } from "@/types/conversation";

const ICONS: Record<string, typeof Wrench> = {
  calculator: Calculator,
  current_datetime: CalendarClock,
  list_documents: Library,
  get_news: Newspaper,
  fetch_web_page: Globe,
};

const LABELS: Record<string, string> = {
  calculator: "Calculator",
  current_datetime: "Date and time",
  list_documents: "Document list",
  get_news: "News search",
  fetch_web_page: "Web page",
};

export function toolLabel(call: Pick<ToolCall, "name" | "source">): string {
  if (call.source.startsWith("mcp:")) {
    const server = call.source.slice(4);
    return `${server} · ${call.name.replace(`mcp_${server}__`, "")}`;
  }
  return LABELS[call.name] ?? call.name;
}

/** Tool calls made for one answer, shown above it. Each chip expands to show input and result. */
export function ToolCallList({ calls }: { calls: ToolCall[] }) {
  if (!calls.length) return null;
  return (
    <ul className="flex flex-col gap-1.5" aria-label="Tools used">
      {calls.map((call) => (
        <ToolCallChip key={call.id} call={call} />
      ))}
    </ul>
  );
}

function ToolCallChip({ call }: { call: ToolCall }) {
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  const Icon = call.source.startsWith("mcp:") ? Plug : (ICONS[call.name] ?? Wrench);
  const running = call.status === "running";
  const failed = call.status === "error";
  return (
    <li className="animate-in fade-in slide-in-from-left-1 duration-300">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={cn(
          "group flex w-full items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:max-w-full",
          call.internet ? "border-highlight/35 bg-highlight/[0.07]" : "border-primary/25 bg-primary/[0.05]",
          failed && "border-destructive/35 bg-destructive/5",
        )}
      >
        <span
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-md",
            call.internet ? "bg-highlight/20 text-highlight-foreground" : "bg-primary/15 text-primary",
          )}
        >
          <Icon className="size-3" aria-hidden />
        </span>
        <span className="font-medium">{toolLabel(call)}</span>
        {call.internet ? (
          <span className="rounded-full bg-highlight/20 px-1.5 py-px text-[10px] font-medium text-highlight-foreground">
            {t("tool.online")}
          </span>
        ) : null}
        <span className="min-w-0 truncate text-muted-foreground">
          {running ? t("tool.running") : (call.summary ?? "")}
        </span>
        {running ? (
          <Loader2 className="ml-auto size-3.5 shrink-0 animate-spin text-primary" aria-label="Running" />
        ) : failed ? (
          <XCircle className="ml-auto size-3.5 shrink-0 text-destructive" aria-label="Failed" />
        ) : (
          <ChevronDown
            className={cn("ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
            aria-hidden
          />
        )}
      </button>
      {open ? (
        <div className="mt-1 space-y-1 rounded-xl border bg-muted/40 px-3 py-2 text-xs animate-in fade-in slide-in-from-top-1">
          <p>
            <span className="text-muted-foreground">Input </span>
            <code className="font-mono break-all">{call.arguments}</code>
          </p>
          {call.summary ? (
            <p>
              <span className="text-muted-foreground">Result </span>
              {call.summary}
            </p>
          ) : null}
          {call.duration_ms !== null ? <p className="text-muted-foreground">{call.duration_ms} ms</p> : null}
        </div>
      ) : null}
    </li>
  );
}
