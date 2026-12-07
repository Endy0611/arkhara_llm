"use server";

import { revalidatePath } from "next/cache";

import { invalid, run, runAdmin } from "@/lib/action-result";
import { settingsSchema, zodFieldErrors } from "@/lib/validation";
import * as systemService from "@/services/system.service";
import type { ActionResult } from "@/types/action";
import type { AppSettings, HealthInfo, ModelsInfo, SystemStatus } from "@/types/system";

export async function getSystemStatusAction(): Promise<ActionResult<SystemStatus>> {
  return run(() => systemService.getSystemStatus());
}

export async function getHealthAction(): Promise<ActionResult<HealthInfo>> {
  return run(() => systemService.getHealth());
}

export async function getModelsAction(): Promise<ActionResult<ModelsInfo>> {
  return run(() => systemService.getModels());
}

export async function getSettingsAction(): Promise<ActionResult<AppSettings>> {
  return run(() => systemService.getSettings());
}

export async function updateSettingsAction(input: unknown): Promise<ActionResult<AppSettings>> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error), "INVALID_CONFIGURATION");
  const result = await runAdmin(() => systemService.updateSettings(parsed.data));
  if (result.success) revalidatePath("/settings");
  return result;
}
