import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/documents/abc" }));
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { email: "owner@example.com" } } }), signOut: vi.fn() },
}));

import { AppTopbar, pageTitle } from "@/components/layout/app-topbar";
import { renderWithProviders } from "@/test/utils";

describe("AppTopbar", () => {
  it("maps routes to page titles", () => {
    expect(pageTitle("/dashboard")).toBe("Dashboard");
    expect(pageTitle("/documents")).toBe("Documents");
    expect(pageTitle("/documents/123")).toBe("Document");
    expect(pageTitle("/chat/1")).toBe("Chat");
    expect(pageTitle("/studio")).toBe("Studio");
    expect(pageTitle("/studio/123")).toBe("Bot");
    expect(pageTitle("/settings")).toBe("Settings");
  });

  it("has the sidebar toggle, the page title and the theme switch", () => {
    renderWithProviders(<AppTopbar />, { sidebar: true });
    expect(screen.getByRole("button", { name: "Toggle sidebar" })).toBeInTheDocument();
    expect(screen.getByText("Document")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /toggle light and dark theme/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Account menu" })).toBeInTheDocument();
  });
});
