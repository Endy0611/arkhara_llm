"use client";

import { Languages } from "lucide-react";
import { usePathname } from "next/navigation";

import { UserMenu } from "@/components/auth/user-menu";
import { ThemeToggleButton } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { translate, useI18n, type MessageKey, type Translate } from "@/lib/i18n";

const APP_NAME = "អក្ខរា";

const TITLES: [prefix: string, key: MessageKey][] = [
  ["/documents/", "nav.document"],
  ["/documents", "nav.documents"],
  ["/chat", "nav.chat"],
  ["/studio/", "nav.bot"],
  ["/studio", "nav.studio"],
  ["/settings", "nav.settings"],
];

const english: Translate = (key, vars) => translate("en", key, vars);

export function pageTitle(pathname: string, t: Translate = english): string {
  if (pathname === "/dashboard") return t("nav.dashboard");
  const key = TITLES.find(([prefix]) => pathname.startsWith(prefix))?.[1];
  return key ? t(key) : APP_NAME;
}

/** Sticky top bar: sidebar collapse button (Ctrl/Cmd+B), current page, language and theme switches. */
export function AppTopbar() {
  const pathname = usePathname();
  const { t, lang, setLang } = useI18n();
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/75 px-3 backdrop-blur-md md:rounded-t-xl md:px-4">
      <SidebarTrigger aria-label={t("topbar.toggleSidebar")} title={`${t("topbar.toggleSidebar")} (Ctrl+B)`} />
      <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-5" />
      <span className="truncate text-sm font-medium">{pageTitle(pathname, t)}</span>
      <div className="ml-auto flex items-center gap-1">
        <span className="mr-1 hidden items-center gap-1.5 rounded-full border border-highlight/30 bg-highlight/10 px-2.5 py-1 text-xs font-medium text-highlight-foreground sm:inline-flex">
          <span className="size-1.5 rounded-full bg-highlight" aria-hidden />
          {t("topbar.local")}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setLang(lang === "en" ? "km" : "en")}
          aria-label={`${t("topbar.language")}: ${lang === "en" ? "English" : "ខ្មែរ"}`}
          title={t("topbar.language")}
          className="gap-1.5 px-2"
        >
          <Languages aria-hidden />
          <span className="text-xs font-medium">{lang === "en" ? "EN" : "ខ្មែរ"}</span>
        </Button>
        <ThemeToggleButton />
        <UserMenu />
      </div>
    </header>
  );
}

export function AppTopbarFallback() {
  return <header className="sticky top-0 z-20 h-14 shrink-0 border-b bg-background/75 md:rounded-t-xl" />;
}
