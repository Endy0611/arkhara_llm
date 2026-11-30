import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/actions/system.action", () => ({ getSystemStatusAction: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

import { getSystemStatusAction } from "@/actions/system.action";
import { SystemStatusPanel } from "@/components/dashboard/system-status-panel";
import { renderWithProviders, systemStatus } from "@/test/utils";

const ok = (data = systemStatus()) => ({ success: true as const, data, error: null });

describe("SystemStatusPanel (FR-19, spec E14)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders skeleton rows while loading", () => {
    vi.mocked(getSystemStatusAction).mockReturnValue(new Promise(() => {}));
    renderWithProviders(<SystemStatusPanel />);
    expect(screen.getByTestId("status-skeleton")).toBeInTheDocument();
  });

  it("renders seven rows with a text label per state and no install block when healthy", async () => {
    vi.mocked(getSystemStatusAction).mockResolvedValue(ok());
    renderWithProviders(<SystemStatusPanel />);
    for (const label of ["API", "SQLite", "ChromaDB", "Storage", "Ollama", "Chat model", "Embedding model"]) {
      expect(await screen.findByText(label)).toBeInTheDocument();
    }
    expect(screen.getAllByText("Online")).toHaveLength(5);
    expect(screen.getAllByText("Installed")).toHaveLength(2);
    expect(screen.queryByText("Install required models")).not.toBeInTheDocument();
  });

  it("shows the install command for a missing model and copies it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    vi.mocked(getSystemStatusAction).mockResolvedValue(
      ok(
        systemStatus({
          embedding_model: { name: "embeddinggemma", availability: "MISSING", install_command: "ollama pull embeddinggemma" },
        }),
      ),
    );
    renderWithProviders(<SystemStatusPanel />);
    expect(await screen.findByText("Install required models")).toBeInTheDocument();
    expect(screen.getByText("ollama pull embeddinggemma")).toBeInTheDocument();
    expect(screen.getByText("Missing")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith("ollama pull embeddinggemma");
  });

  it("shows the Ollama hint and both install commands when Ollama is down", async () => {
    vi.mocked(getSystemStatusAction).mockResolvedValue(
      ok(
        systemStatus({
          ollama: { status: "DOWN", message: "Ollama is not reachable. Start Ollama on the host.", base_url: "x" },
          chat_model: { name: "qwen3:8b", availability: "UNKNOWN", install_command: "ollama pull qwen3:8b" },
          embedding_model: { name: "embeddinggemma", availability: "UNKNOWN", install_command: "ollama pull embeddinggemma" },
        }),
      ),
    );
    renderWithProviders(<SystemStatusPanel />);
    expect(await screen.findByText("Start Ollama on the host, then click Retry.")).toBeInTheDocument();
    expect(screen.getByText("ollama pull qwen3:8b")).toBeInTheDocument();
    expect(screen.getAllByText("Unknown")).toHaveLength(2);
  });

  it("shows an error with Retry that refetches", async () => {
    vi.mocked(getSystemStatusAction).mockResolvedValue({
      success: false,
      data: null,
      error: { code: "BACKEND_UNAVAILABLE", message: "The អក្ខរា backend is not reachable.", details: null },
    });
    renderWithProviders(<SystemStatusPanel />);
    expect(await screen.findByText("The អក្ខរា backend is not reachable.")).toBeInTheDocument();
    vi.mocked(getSystemStatusAction).mockResolvedValue(ok());
    await userEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("API")).toBeInTheDocument();
    expect(getSystemStatusAction).toHaveBeenCalledTimes(2);
  });
});
