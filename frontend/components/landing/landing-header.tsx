"use client";

import { Languages, Menu, X } from "lucide-react";
import { motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { AppLogoMark } from "@/components/layout/app-logo";
import { ThemeToggleButton } from "@/components/layout/theme-toggle";
import { AuthCta, useAuthState } from "@/components/landing/auth-cta";
import { useActiveSection } from "@/components/landing/landing-motion";
import { LANDING_SECTIONS } from "@/components/landing/nav";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

const SECTION_IDS = LANDING_SECTIONS.map(([id]) => id);

/** Same switch as the app top bar (kept small and local so the app shell stays untouched). */
export function LanguageButton() {
  const { t, lang, setLang } = useI18n();
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => setLang(lang === "en" ? "km" : "en")}
      aria-label={`${t("topbar.language")}: ${lang === "en" ? "English" : "ខ្មែរ"}`}
      title={t("topbar.language")}
      className="l-tool gap-1.5 px-2"
    >
      <Languages aria-hidden />
      <span className="text-xs font-semibold">{lang === "en" ? "EN" : "ខ្មែរ"}</span>
    </Button>
  );
}

export function SkipLink() {
  const { t } = useI18n();
  return (
    <a
      href="#main"
      onClick={() => document.getElementById("main")?.focus({ preventScroll: true })}
      className="fixed top-2 left-2 z-[60] -translate-y-20 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-lg transition-transform focus-visible:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {t("landing.skip")}
    </a>
  );
}

/** Floating glass navbar: logo, section links with a sliding active pill, language and theme switches, sign-in actions. */
export function LandingHeader() {
  const { t } = useI18n();
  const signedIn = useAuthState()?.signedIn === true;
  const active = useActiveSection(SECTION_IDS);
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0;
        setScrolled(window.scrollY > 24);
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="l-header" data-scrolled={scrolled ? "" : undefined}>
      <div className="l-nav-pill">
        <Link href="/" className="l-brand" aria-label={t("landing.home")}>
          <AppLogoMark className="size-7" />
          <span className="l-brand-name">អក្ខរា</span>
        </Link>
        <MotionConfig reducedMotion="user">
          <nav aria-label={t("landing.nav.label")} className="l-nav">
            {LANDING_SECTIONS.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="l-nav-link" aria-current={active === id ? "location" : undefined}>
                {active === id ? (
                  <motion.span
                    layoutId="l-nav-active"
                    className="l-nav-indicator"
                    transition={{ type: "spring", stiffness: 420, damping: 36 }}
                  />
                ) : null}
                {t(label)}
              </a>
            ))}
          </nav>
        </MotionConfig>
        <div className="l-nav-tools">
          <LanguageButton />
          <ThemeToggleButton />
          {signedIn ? null : (
            <Link href="/login" prefetch={false} className="l-nav-login">
              {t("landing.nav.login")}
            </Link>
          )}
          <AuthCta register start pill="light" />
          <Button
            variant="ghost"
            size="icon-sm"
            className="l-tool l-menu-btn"
            aria-expanded={open}
            aria-controls="landing-menu"
            aria-label={t("landing.nav.menu")}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X aria-hidden /> : <Menu aria-hidden />}
          </Button>
        </div>
      </div>
      <nav id="landing-menu" aria-label={t("landing.nav.label")} hidden={!open} className="l-drawer">
        <ul>
          {LANDING_SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a
                href={`#${id}`}
                onClick={() => setOpen(false)}
                aria-current={active === id ? "location" : undefined}
                className="l-drawer-link"
              >
                {t(label)}
              </a>
            </li>
          ))}
          {signedIn ? null : (
            <li>
              <Link href="/login" prefetch={false} className="l-drawer-link">
                {t("landing.nav.login")}
              </Link>
            </li>
          )}
        </ul>
      </nav>
    </header>
  );
}