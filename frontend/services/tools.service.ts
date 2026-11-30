import "server-only";

import { apiFetch } from "@/lib/api";
import type { ToolSettings, ToolsInfo } from "@/types/tools";

export function getTools(): Promise<ToolsInfo> {
  return apiFetch<ToolsInfo>("/tools");
}

export function updateToolSettings(body: ToolSettings): Promise<ToolsInfo> {
  return apiFetch<ToolsInfo>("/tools/settings", { method: "PUT", json: body });
}
