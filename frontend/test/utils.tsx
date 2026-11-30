import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";

import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { SystemStatus } from "@/types/system";

export function renderWithProviders(ui: ReactElement, { sidebar = false }: { sidebar?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrap = (children: ReactNode) => (
    <QueryClientProvider client={client}>
      <TooltipProvider>{sidebar ? <SidebarProvider>{children}</SidebarProvider> : children}</TooltipProvider>
    </QueryClientProvider>
  );
  return { client, ...render(wrap(ui)) };
}

export function systemStatus(overrides: Partial<SystemStatus> = {}): SystemStatus {
  return {
    api: { status: "UP" },
    sqlite: { status: "UP", message: null },
    chroma: { status: "UP", message: null },
    storage: { status: "UP", message: null },
    ollama: { status: "UP", message: null, base_url: "http://localhost:11434" },
    chat_model: { name: "qwen3:8b", availability: "AVAILABLE", install_command: null },
    embedding_model: { name: "embeddinggemma", availability: "AVAILABLE", install_command: null },
    checked_at: "2026-11-29T00:00:00+00:00",
    ...overrides,
  };
}

export function sseResponse(frames: string[], { status = 200 }: { status?: number } = {}): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
  return new Response(body, { status, headers: { "Content-Type": "text/event-stream" } });
}

export function frame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}
