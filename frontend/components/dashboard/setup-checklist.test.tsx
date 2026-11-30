import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("@/actions/system.action", () => ({ getSystemStatusAction: vi.fn() }));
vi.mock("@/actions/conversation.action", () => ({ createConversationAction: vi.fn() }));
vi.mock("@/actions/document.action", () => ({ addSampleDocumentAction: vi.fn() }));

import { addSampleDocumentAction } from "@/actions/document.action";
import { getSystemStatusAction } from "@/actions/system.action";
import { computeSetupSteps, SetupChecklist } from "@/components/dashboard/setup-checklist";
import { renderWithProviders, systemStatus } from "@/test/utils";
import type { DocumentCounts } from "@/types/document";

const counts = (overrides: Partial<DocumentCounts> = {}): DocumentCounts => ({
  total: 0,
  ready: 0,
  processing: 0,
  failed: 0,
  outdated: 0,
  ...overrides,
});

const ok = (data: unknown) => ({ success: true, data, error: null });

beforeEach(() => vi.clearAllMocks());

describe("computeSetupSteps", () => {
  it("marks each step from status, documents and conversations", () => {
    const steps = computeSetupSteps(systemStatus(), counts({ ready: 1 }), 0);
    expect(steps.map((s) => [s.id, s.done])).toEqual([
      ["ollama", true],
      ["chatModel", true],
      ["embedModel", true],
      ["document", true],
      ["chat", false],
    ]);
  });

  it("treats a missing model and an offline Ollama as not done", () => {
    const status = systemStatus({
      ollama: { status: "DOWN", message: null, base_url: "x" },
      chat_model: { name: "qwen3:8b", availability: "UNKNOWN", install_command: null },
      embedding_model: { name: "embeddinggemma", availability: "UNKNOWN", install_command: null },
    });
    const done = computeSetupSteps(status, counts(), 0).filter((s) => s.done);
    expect(done).toHaveLength(0);
  });
});

describe("SetupChecklist", () => {
  it("shows the install command for a missing chat model", async () => {
    vi.mocked(getSystemStatusAction).mockResolvedValue(
      ok(
        systemStatus({
          chat_model: { name: "gemma3:4b", availability: "MISSING", install_command: "ollama pull gemma3:4b" },
        }),
      ) as never,
    );
    renderWithProviders(<SetupChecklist counts={counts()} conversationTotal={0} />);
    expect(await screen.findByText("ollama pull gemma3:4b")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
  });

  it("adds the sample PDF from the document step", async () => {
    vi.mocked(getSystemStatusAction).mockResolvedValue(ok(systemStatus()) as never);
    vi.mocked(addSampleDocumentAction).mockResolvedValue(ok({ items: [], accepted: 1, rejected: 0 }) as never);
    renderWithProviders(<SetupChecklist counts={counts()} conversationTotal={0} />);
    await userEvent.click(await screen.findByRole("button", { name: /try the sample pdf/i }));
    await waitFor(() => expect(addSampleDocumentAction).toHaveBeenCalledOnce());
  });

  it("renders nothing once everything is done, and while data is loading", async () => {
    vi.mocked(getSystemStatusAction).mockResolvedValue(ok(systemStatus()) as never);
    const done = renderWithProviders(<SetupChecklist counts={counts({ ready: 2 })} conversationTotal={3} />);
    await waitFor(() => expect(getSystemStatusAction).toHaveBeenCalled());
    expect(done.container).toBeEmptyDOMElement();
    const loading = renderWithProviders(<SetupChecklist counts={undefined} conversationTotal={undefined} />);
    expect(loading.container).toBeEmptyDOMElement();
  });
});