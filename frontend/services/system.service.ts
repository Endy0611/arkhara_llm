import "server-only";

import { ApiError, apiFetch, apiRaw, getApiBaseUrl } from "@/lib/api";
import type { AppSettings, EditableSettings, HealthInfo, ModelsInfo, SystemStatus } from "@/types/system";

/** /health lives outside the /api/v1 prefix. */
export async function getHealth(): Promise<HealthInfo> {
  const origin = new URL(getApiBaseUrl()).origin;
  const response = await fetch(`${origin}/health`, { cache: "no-store", signal: AbortSignal.timeout(5_000) }).catch(
    () => null,
  );
  if (!response?.ok) {
    throw new ApiError("BACKEND_UNAVAILABLE", "The backend is not reachable.", 503);
  }
  return (await response.json()) as HealthInfo;
}

export function getSystemStatus(): Promise<SystemStatus> {
  return apiFetch<SystemStatus>("/system/status");
}

export function getModels(): Promise<ModelsInfo> {
  return apiFetch<ModelsInfo>("/system/models");
}

export function getSettings(): Promise<AppSettings> {
  return apiFetch<AppSettings>("/system/settings");
}

export function updateSettings(body: EditableSettings): Promise<AppSettings> {
  return apiFetch<AppSettings>("/system/settings", { method: "PUT", json: body });
}

/** Backup zip. Used only by the backup route handler (documented exception: binary download). */
export function openBackup(): Promise<Response> {
  return apiRaw("/system/backup", { timeoutMs: 300_000 });
}