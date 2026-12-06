"use client";

import { Languages, Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { AppLogoMark } from "@/components/layout/app-logo";
import { ThemeToggleButton } from "@/components/layout/theme-toggle";
import { AuthCta } from "@/components/landing/auth-cta";
import { LANDING_SECTIONS } from "@/components/landing/nav";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";


/** Same switch as the app top bar (kept small and local so the app shell stays untouched). */
function LanguageButton() {
  const { t, lang, setLang } = useI18n();
  return (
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
  );
}

export function SkipLink() {
  const { t } = useI18n();
  return (
    <a
      href="#main"
      className="fixed top-2 left-2 z-[60] -translate-y-20 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-lg transition-transform focus-visible:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {t("landing.skip")}
    </a>
  );
}

/** Sticky landing header: logo, section links, language and theme switches, and the sign-in call to action. */
export function LandingHeader() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="landing-header sticky top-0 z-50 border-b border-border/70 bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/72">
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-2 px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-label={t("landing.home")}
        >
          <AppLogoMark className="size-7" />
          <span className="hidden text-[0.95rem] font-semibold tracking-tight sm:inline">អក្ខរា</span>
        </Link>
        <nav aria-label={t("landing.nav.label")} className="ml-6 hidden items-center gap-0.5 lg:flex">
          {LANDING_SECTIONS.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {t(label)}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <LanguageButton />
          <ThemeToggleButton />
          <AuthCta className="ml-1" />
          <Button
            variant="ghost"
            size="icon-sm"
            className="lg:hidden"
            aria-expanded={open}
            aria-controls="landing-menu"
            aria-label={t("landing.nav.menu")}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X aria-hidden /> : <Menu aria-hidden />}
          </Button>
        </div>
      </div>
      <nav
        id="landing-menu"
        aria-label={t("landing.nav.label")}
        hidden={!open}
        className="border-t border-border/70 px-4 pt-2 pb-4 sm:px-6 lg:hidden"
      >
        <ul className="mx-auto flex max-w-7xl flex-col">
          {LANDING_SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a
                href={`#${id}`}
                onClick={() => setOpen(false)}
                className="block rounded-md px-2 py-2.5 text-[0.95rem] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {t(label)}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}