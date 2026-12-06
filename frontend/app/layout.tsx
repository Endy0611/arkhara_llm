import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";

import { Providers } from "@/components/layout/providers";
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
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
