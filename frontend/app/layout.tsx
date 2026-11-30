import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import { Suspense } from "react";

import { AppSidebar, AppSidebarFallback } from "@/components/layout/app-sidebar";
import { AppTopbar, AppTopbarFallback } from "@/components/layout/app-topbar";
import { Providers } from "@/components/layout/providers";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

import "./globals.css";
import "sileo/styles.css";

export const metadata: Metadata = {
  title: { default: "អក្ខរា", template: "%s · អក្ខរា" },
  description: "Your Documents. Your Knowledge. Your Local AI.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f9fb" },
    { media: "(prefers-color-scheme: dark)", color: "#16181c" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={cn("h-full antialiased", GeistSans.variable, GeistMono.variable)} suppressHydrationWarning>
      <body className="min-h-full">
        <Providers>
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
        </Providers>
      </body>
    </html>
  );
}
