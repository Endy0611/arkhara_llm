import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/actions/system.action", () => ({ getSystemStatusAction: vi.fn() }));

import { getSystemStatusAction } from "@/actions/system.action";
import { OllamaStatus } from "@/components/layout/ollama-status";
import { renderWithProviders, systemStatus } from "@/test/utils";

describe("OllamaStatus (FR-18, spec E14)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows a skeleton while loading", () => {
    vi.mocked(getSystemStatusAction).mockReturnValue(new Promise(() => {}));
    renderWithProviders(<OllamaStatus />);
    expect(screen.getByTestId("ollama-status-skeleton")).toBeInTheDocument();
  });

  it("shows Ollama ready", async () => {
    vi.mocked(getSystemStatusAction).mockResolvedValue({ success: true, data: systemStatus(), error: null });
    renderWithProviders(<OllamaStatus />);
    expect(await screen.findByText("Ollama ready")).toBeInTheDocument();
  });

  it("shows Model missing", async () => {
    vi.mocked(getSystemStatusAction).mockResolvedValue({
      success: true,
      data: systemStatus({
        embedding_model: { name: "embeddinggemma", availability: "MISSING", install_command: "ollama pull embeddinggemma" },
      }),
      error: null,
    });
    renderWithProviders(<OllamaStatus />);
    expect(await screen.findByText("Model missing")).toBeInTheDocument();
    expect(screen.getByText("Install: embeddinggemma")).toBeInTheDocument();
  });

  it("shows Ollama offline", async () => {
    vi.mocked(getSystemStatusAction).mockResolvedValue({
      success: true,
      data: systemStatus({ ollama: { status: "DOWN", message: "x", base_url: "http://h" } }),
      error: null,
    });
    renderWithProviders(<OllamaStatus />);
    expect(await screen.findByText("Ollama offline")).toBeInTheDocument();
  });

  it("shows Backend unreachable when the action fails", async () => {
    vi.mocked(getSystemStatusAction).mockResolvedValue({
      success: false,
      data: null,
      error: { code: "BACKEND_UNAVAILABLE", message: "down", details: null },
    });
    renderWithProviders(<OllamaStatus />);
    expect(await screen.findByText("Backend unreachable")).toBeInTheDocument();
  });
});
