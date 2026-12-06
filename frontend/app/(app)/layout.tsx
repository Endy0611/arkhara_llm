import type { ReactNode } from "react";
import { Suspense } from "react";

import { AppSidebar, AppSidebarFallback } from "@/components/layout/app-sidebar";
import { AppTopbar, AppTopbarFallback } from "@/components/layout/app-topbar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

/** The signed-in application: sidebar, top bar and the pages inside them. */
export default function AppShellLayout({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider>
      <Suspense fallback={<AppSidebarFallback />}>
        <AppSidebar />
      </Suspense>
      <SidebarInset className="app-backdrop overflow-x-clip">
        <Suspense fallback={<AppTopbarFallback />}>
          <AppTopbar />
        </Suspense>
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}