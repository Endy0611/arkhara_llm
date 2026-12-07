"use server";

import { z } from "zod";

import { invalid, run, runAdmin } from "@/lib/action-result";
import { zodFieldErrors } from "@/lib/validation";
import * as toolsService from "@/services/tools.service";
import type { ActionResult } from "@/types/action";
import type { ToolsInfo } from "@/types/tools";

const toolSettingsSchema = z.object({ tools_enabled: z.boolean(), internet_tools_enabled: z.boolean() }).strict();

export async function getToolsAction(): Promise<ActionResult<ToolsInfo>> {
  return run(() => toolsService.getTools());
}

export async function updateToolSettingsAction(input: unknown): Promise<ActionResult<ToolsInfo>> {
  const parsed = toolSettingsSchema.safeParse(input);
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  return runAdmin(() => toolsService.updateToolSettings(parsed.data));
}
