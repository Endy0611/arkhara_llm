import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("@/actions/conversation.action", () => ({ exportConversationAction: vi.fn() }));

import { exportConversationAction } from "@/actions/conversation.action";
import { ExportButton } from "@/components/chat/export-button";
import { toast } from "@/lib/toast";
import { renderWithProviders } from "@/test/utils";

beforeEach(() => vi.clearAllMocks());

describe("ExportButton", () => {
  it("downloads the Markdown returned by the backend under its filename", async () => {
    vi.mocked(exportConversationAction).mockResolvedValue({
      success: true,
      data: { filename: "My chat.md", content: "# My chat" },
      error: null,
    } as never);
    const create = vi.fn(() => "blob:test");
    const revoke = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    renderWithProviders(<ExportButton conversationId="c1" />);
    await userEvent.click(screen.getByRole("button", { name: /export/i }));

    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(exportConversationAction).toHaveBeenCalledWith("c1");
    expect(create).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith("blob:test");
    expect(toast.success).toHaveBeenCalled();
    click.mockRestore();
  });

  it("reports a failed export and stays disabled when told to", async () => {
    vi.mocked(exportConversationAction).mockResolvedValue({
      success: false,
      data: null,
      error: { code: "CONVERSATION_NOT_FOUND", message: "gone", details: null },
    } as never);
    renderWithProviders(<ExportButton conversationId="c1" />);
    await userEvent.click(screen.getByRole("button", { name: /export/i }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    renderWithProviders(<ExportButton conversationId="c1" disabled />);
    expect(screen.getAllByRole("button", { name: /export/i }).at(-1)).toBeDisabled();
  });
});