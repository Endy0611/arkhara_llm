import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/actions/system.action", () => ({
  getSystemStatusAction: vi.fn().mockResolvedValue({ success: false, data: null, error: { code: "X", message: "x", details: null } }),
}));
vi.mock("@/actions/conversation.action", () => ({
  listConversationsAction: vi.fn().mockResolvedValue({
    success: true,
    data: { items: [{ id: "c1", title: "About Java", created_at: "", updated_at: "" }], total: 1, page: 1, size: 30 },
    error: null,
  }),
  createConversationAction: vi.fn(),
  renameConversationAction: vi.fn(),
  deleteConversationAction: vi.fn(),
}));

import { AppSidebar } from "@/components/layout/app-sidebar";
import { useRole } from "@/hooks/use-role";
import { renderWithProviders } from "@/test/utils";

const EXISTING_ROUTES = ["/dashboard", "/documents", "/studio", "/settings", "/chat/c1"];

describe("AppSidebar (FR-18, RL-36)", () => {
  it("links only to existing routes", async () => {
    renderWithProviders(<AppSidebar />, { sidebar: true });
    await screen.findByText("About Java");
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) expect(EXISTING_ROUTES).toContain(href);
  });

  it("has New Chat, navigation, history and the status indicator", async () => {
    renderWithProviders(<AppSidebar />, { sidebar: true });
    expect(screen.getByRole("button", { name: /new chat/i })).toBeInTheDocument();
    for (const label of ["Dashboard", "Documents", "Studio", "Settings"]) {
      expect(screen.getByRole("link", { name: new RegExp(label) })).toBeInTheDocument();
    }
    expect(await screen.findByText("Backend unreachable")).toBeInTheDocument();
    const history = screen.getByText("History").closest("[data-sidebar=group]") as HTMLElement;
    expect(within(history).getByText("About Java")).toBeInTheDocument();
  });
});

describe("AppSidebar for a normal user", () => {
  it("labels Settings as Account, because system settings are admin-only", async () => {
    vi.mocked(useRole).mockReturnValue("user");
    renderWithProviders(<AppSidebar />, { sidebar: true });
    expect(screen.getByRole("link", { name: /Account/ })).toHaveAttribute("href", "/settings");
    expect(screen.queryByRole("link", { name: /^Settings$/ })).toBeNull();
    vi.mocked(useRole).mockReturnValue("admin");
    await screen.findByText("About Java");
  });
});