"use client";

import { sileo } from "sileo";

/** The only place that imports Sileo (RL-33). Components call these helpers. */
export const toast = {
  success: (title: string, description?: string) => sileo.success({ title, description }),
  error: (title: string, description?: string) => sileo.error({ title, description }),
  info: (title: string, description?: string) => sileo.info({ title, description }),
  warning: (title: string, description?: string) => sileo.warning({ title, description }),
};
