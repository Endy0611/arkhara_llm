import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/system.service", () => ({
  getSystemStatus: vi.fn(),
  getHealth: vi.fn(),
  getModels: vi.fn(),
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
}));
vi.mock("@/services/tools.service", () => ({ getTools: vi.fn(), updateToolSettings: vi.fn() }));

import { getSystemStatusAction, updateSettingsAction } from "@/actions/system.action";
import { updateToolSettingsAction } from "@/actions/tools.action";
import { requireOwner } from "@/lib/auth-guard";
import * as toolsService from "@/services/tools.service";
import { ApiError } from "@/lib/api";
import * as service from "@/services/system.service";
import { systemStatus } from "@/test/utils";

const VALID = {
  chat_model: "qwen3:8b",
  temperature: 0.7,
  top_k: 5,
  max_context_characters: 12000,
  chunk_size: 600,
  chunk_overlap: 100,
  system_prompt: "Be brief.",
};

describe("system actions (FR-16, FR-17)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("refuses admin-only changes for a normal user (FORBIDDEN) and allows reads", async () => {
    const user = { userId: "u2", email: "user@example.com", role: "user" as const };
    vi.mocked(requireOwner).mockResolvedValue(user);
    try {
      expect((await updateSettingsAction(VALID)).error?.code).toBe("FORBIDDEN");
      expect((await updateToolSettingsAction({ tools_enabled: true, internet_tools_enabled: false })).error?.code).toBe("FORBIDDEN");
      expect(service.updateSettings).not.toHaveBeenCalled();
      expect(toolsService.updateToolSettings).not.toHaveBeenCalled();
      vi.mocked(service.getSystemStatus).mockResolvedValue(systemStatus());
      expect((await getSystemStatusAction()).success).toBe(true);
    } finally {
      vi.mocked(requireOwner).mockResolvedValue({ userId: "owner", email: "owner@example.com", role: "admin" });
    }
  });

  it("returns a success result", async () => {
    vi.mocked(service.getSystemStatus).mockResolvedValue(systemStatus());
    const result = await getSystemStatusAction();
    expect(result).toEqual({ success: true, data: systemStatus(), error: null });
  });

  it("returns an error result on ApiError with a readable message", async () => {
    vi.mocked(service.getSystemStatus).mockRejectedValue(new ApiError("OLLAMA_UNAVAILABLE", "x", 503));
    expect(await getSystemStatusAction()).toEqual({
      success: false,
      data: null,
      error: {
        code: "OLLAMA_UNAVAILABLE",
        message: "The local AI runtime (Ollama) is not reachable. Start Ollama and try again.",
        details: null,
      },
    });
  });

  it("returns an error result on network failure and never throws", async () => {
    vi.mocked(service.getSystemStatus).mockRejectedValue(new Error("boom"));
    const result = await getSystemStatusAction();
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe("INTERNAL_ERROR");
  });

  it("uses the backend message for specific codes and a fallback for unknown codes", async () => {
    vi.mocked(service.getSystemStatus).mockRejectedValue(new ApiError("SOMETHING_NEW", "", 500));
    expect((await getSystemStatusAction()).error?.message).toBe("Something went wrong. Please try again.");
  });

  it.each([
    ["temperature", 2.1],
    ["top_k", 0],
    ["top_k", 11],
    ["max_context_characters", 999],
    ["chunk_size", 2001],
    ["chunk_overlap", 300],
    ["system_prompt", "   "],
  ])("rejects out-of-range %s without calling the service", async (field, value) => {
    const result = await updateSettingsAction({ ...VALID, [field]: value });
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe("INVALID_CONFIGURATION");
    expect((result.error?.details as { field: string }[])[0].field).toBe(field);
    expect(service.updateSettings).not.toHaveBeenCalled();
  });

  it("rejects unknown fields", async () => {
    const result = await updateSettingsAction({ ...VALID, embedding_model: "x" });
    expect(result.success).toBe(false);
  });

  it("forwards valid settings", async () => {
    vi.mocked(service.updateSettings).mockResolvedValue({ ...VALID } as never);
    const result = await updateSettingsAction(VALID);
    expect(result.success).toBe(true);
    expect(service.updateSettings).toHaveBeenCalledWith(VALID);
  });
});
