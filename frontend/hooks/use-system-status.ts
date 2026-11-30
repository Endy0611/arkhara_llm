"use client";

import { useQuery } from "@tanstack/react-query";

import { getSystemStatusAction } from "@/actions/system.action";
import { queryKeys, unwrap } from "@/lib/query";

export const STATUS_REFRESH_MS = 30_000;

/** Shared by the sidebar indicator and the dashboard panel (one query key, no duplicate fetching). */
export function useSystemStatus() {
  return useQuery({
    queryKey: queryKeys.systemStatus,
    queryFn: async () => unwrap(await getSystemStatusAction()),
    refetchInterval: STATUS_REFRESH_MS,
    refetchOnWindowFocus: true,
    retry: false,
  });
}
