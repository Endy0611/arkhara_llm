"use client";

import { Languages } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AppLogoMark } from "@/components/layout/app-logo";
import { ThemeToggleButton } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

/** Centered card layout for /login and /setup: logo, language and theme switches, no sidebar. */
export function AuthShell({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useI18n();
  return (
    <div className="app-backdrop flex min-h-svh flex-col">
      <header className="flex items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
          <AppLogoMark />
          <span className="text-sm font-semibold tracking-tight">អក្ខរា</span>
        </Link>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setLang(lang === "en" ? "km" : "en")}
            aria-label={`${t("topbar.language")}: ${lang === "en" ? "English" : "ខ្មែរ"}`}
            className="gap-1.5 px-2"
          >
            <Languages aria-hidden />
            <span className="text-xs font-medium">{lang === "en" ? "EN" : "ខ្មែរ"}</span>
          </Button>
          <ThemeToggleButton />
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-16 pt-4">
        <div className="w-full max-w-sm animate-in fade-in slide-in-from-bottom-2 duration-300">
          {children}
          <p className="mt-6 text-center text-xs text-muted-foreground">{t("auth.tagline")}</p>
        </div>
      </main>
    </div>
  );
}

export function AuthFormSkeleton() {
  return <div className="h-80 w-full animate-pulse rounded-xl border bg-card" aria-hidden />;
}