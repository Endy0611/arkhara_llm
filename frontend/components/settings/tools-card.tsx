"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, Info, Plug, Wrench } from "lucide-react";

import { getToolsAction, updateToolSettingsAction } from "@/actions/tools.action";
import { toolLabel } from "@/components/chat/tool-calls";
import { ErrorState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { errorMessage, queryKeys, unwrap } from "@/lib/query";
import { useI18n } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { ToolSettings } from "@/types/tools";

const SERVER_TONE = {
  connected: "border-success/30 bg-success/10 text-success",
  error: "border-destructive/30 bg-destructive/10 text-destructive",
  disabled: "border-border text-muted-foreground",
} as const;

export function ToolsCard() {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const tools = useQuery({ queryKey: queryKeys.tools, queryFn: async () => unwrap(await getToolsAction()) });
  const save = useMutation({
    mutationFn: async (body: ToolSettings) => unwrap(await updateToolSettingsAction(body)),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.tools, data);
      toast.success(t("tools.saved"));
    },
    onError: (error) => toast.error("Could not save tool settings", errorMessage(error)),
  });

  return (
    <Card className="shadow-xs">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wrench className="size-4 text-primary" aria-hidden /> {t("tools.title")}
        </CardTitle>
        <CardDescription>{t("tools.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {tools.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : tools.isError ? (
          <ErrorState message={errorMessage(tools.error)} onRetry={() => void tools.refetch()} />
        ) : (
          <>
            <ToggleRow
              id="tools-enabled"
              title={t("tools.use")}
              description={t("tools.useHint")}
              checked={tools.data.tools_enabled}
              disabled={save.isPending}
              onChange={(checked) =>
                save.mutate({ tools_enabled: checked, internet_tools_enabled: tools.data.internet_tools_enabled })
              }
            />
            <ToggleRow
              id="internet-tools"
              title={t("tools.internet")}
              description={t("tools.internetHint")}
              warning
              checked={tools.data.internet_tools_enabled}
              disabled={save.isPending || !tools.data.tools_enabled}
              onChange={(checked) => save.mutate({ tools_enabled: tools.data.tools_enabled, internet_tools_enabled: checked })}
            />

            {tools.data.notice ? (
              <p className="flex items-start gap-2 rounded-xl bg-highlight/10 px-3 py-2 text-sm text-highlight-foreground">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> {tools.data.notice}
              </p>
            ) : null}

            <div className="space-y-2">
              <p className="text-sm font-medium">{t("tools.available")}</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {tools.data.tools.map((tool) => (
                  <li
                    key={tool.name}
                    className={cn(
                      "flex items-start gap-2.5 rounded-xl border px-3 py-2 transition-opacity",
                      !tool.available && "opacity-55",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg",
                        tool.internet ? "bg-highlight/15 text-highlight-foreground" : "bg-primary/10 text-primary",
                      )}
                    >
                      {tool.source.startsWith("mcp:") ? (
                        <Plug className="size-3.5" aria-hidden />
                      ) : tool.internet ? (
                        <Globe className="size-3.5" aria-hidden />
                      ) : (
                        <Wrench className="size-3.5" aria-hidden />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                        {toolLabel(tool)}
                        {tool.internet ? (
                          <Badge variant="outline" className="border-highlight/40 text-[10px] text-highlight-foreground">
                            {t("tool.online")}
                          </Badge>
                        ) : null}
                      </span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">{tool.description}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">{t("tools.servers")}</p>
              {tools.data.mcp_servers.length === 0 ? (
                <p className="rounded-xl border border-dashed px-3 py-3 text-sm text-muted-foreground">
                  No MCP servers configured. Copy <code className="font-mono">backend/mcp_servers.example.json</code> to{" "}
                  <code className="font-mono">backend/{tools.data.mcp_config_file}</code>, add servers, and restart the
                  backend. Servers are only added from that file, never from the browser.
                </p>
              ) : (
                <ul className="space-y-2">
                  {tools.data.mcp_servers.map((server) => (
                    <li key={server.name} className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-sm">
                      <Plug className="size-4 text-primary" aria-hidden />
                      <span className="font-medium">{server.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {server.transport} · {server.tool_count} tool{server.tool_count === 1 ? "" : "s"}
                        {server.internet ? " · online" : " · local"}
                      </span>
                      <Badge variant="outline" className={cn("ml-auto", SERVER_TONE[server.status])}>
                        {server.status}
                      </Badge>
                      {server.error ? <p className="w-full text-xs text-destructive">{server.error}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ToggleRow({
  id,
  title,
  description,
  checked,
  disabled,
  warning = false,
  onChange,
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  warning?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 rounded-xl border px-4 py-3",
        warning && checked && "border-highlight/40 bg-highlight/[0.06]",
      )}
    >
      <label htmlFor={id} className="min-w-0 cursor-pointer space-y-0.5">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </label>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}
