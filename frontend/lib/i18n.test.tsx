import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/documents" }));

import { AppTopbar } from "@/components/layout/app-topbar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { I18nProvider, translate } from "@/lib/i18n";

afterEach(() => window.localStorage.clear());

describe("i18n", () => {
  it("fills variables and falls back to English", () => {
    expect(translate("en", "docs.page", { page: 2, total: 5 })).toBe("Page 2 of 5");
    expect(translate("km", "docs.page", { page: 2, total: 5 })).toBe("ទំព័រ 2 នៃ 5");
    expect(translate("km", "nav.documents")).toBe("ឯកសារ");
  });

  it("switches the interface to Khmer from the top bar and remembers it", async () => {
    render(
      <I18nProvider>
        <TooltipProvider>
          <SidebarProvider>
            <AppTopbar />
          </SidebarProvider>
        </TooltipProvider>
      </I18nProvider>,
    );
    expect(screen.getByText("Documents")).toBeInTheDocument();
    await act(() => userEvent.click(screen.getByRole("button", { name: /Language/ })));
    expect(screen.getByText("ឯកសារ")).toBeInTheDocument();
    expect(window.localStorage.getItem("akkhara-lang")).toBe("km");
    expect(document.documentElement.lang).toBe("km");
  });
});
