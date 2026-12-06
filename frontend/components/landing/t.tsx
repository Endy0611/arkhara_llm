"use client";

import { useI18n, type MessageKey } from "@/lib/i18n";

/** Translated text leaf, so server-rendered sections stay server components (English on the server, then the chosen language). */
export function T({ k, vars }: { k: MessageKey; vars?: Record<string, string | number> }) {
  const { t } = useI18n();
  return <>{t(k, vars)}</>;
}