"use client";

import "lenis/dist/lenis.css";

import Lenis from "lenis";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import { useI18n, type MessageKey } from "@/lib/i18n";

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** Id of the last section whose top has passed 35 % of the viewport (drives the header's active link). */
export function useActiveSection(ids: string[]): string {
  const key = ids.join(",");
  const [active, setActive] = useState(ids[0] ?? "");
  useEffect(() => {
    const list = key.split(",");
    let raf = 0;
    const update = () => {
      raf = 0;
      const line = window.innerHeight * 0.35;
      let current = list[0];
      for (const id of list) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      setActive(current);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [key]);
  return active;
}

/** Page-wide motion: Lenis smooth scrolling and magnetic primary buttons. Both stay off under reduced motion. */
export function LandingEffects() {
  useEffect(() => {
    if (reducedMotion()) return;
    const lenis = new Lenis({ autoRaf: true, anchors: { offset: -96 } });
    let current: HTMLElement | null = null;
    const reset = () => {
      if (current) current.style.transform = "";
      current = null;
    };
    const onMove = (event: PointerEvent) => {
      const el = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-magnetic]") : null;
      if (el !== current) reset();
      if (!el) return;
      current = el;
      const r = el.getBoundingClientRect();
      const dx = event.clientX - (r.left + r.width / 2);
      const dy = event.clientY - (r.top + r.height / 2);
      el.style.transform = `translate(${(dx * 0.18).toFixed(1)}px, ${(dy * 0.3).toFixed(1)}px)`;
    };
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (finePointer) document.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", reset);
    return () => {
      lenis.destroy();
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", reset);
      reset();
    };
  }, []);
  return null;
}

const STEPS = [1, 2, 3, 4] as const;
const k = (key: string) => key as MessageKey;

/** How it works: a vertical timeline whose active step (the one at mid-screen) drives a sticky mockup. */
export function HowSteps() {
  const { t } = useI18n();
  const [active, setActive] = useState(1);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const items = listRef.current?.querySelectorAll<HTMLElement>("[data-step]");
    if (!items?.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.step));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="how-grid">
      <ol ref={listRef} className="how-steps" style={{ "--how-progress": (active - 1) / (STEPS.length - 1) } as CSSProperties}>
        {STEPS.map((n) => (
          <li key={n} data-step={n} data-active={active === n ? "" : undefined} className="how-step">
            <span className="how-dot" aria-hidden>
              {n}
            </span>
            <h3 className="l-h3">{t(k(`landing.how.step${n}.title`))}</h3>
            <p className="mt-3">{t(k(`landing.how.step${n}.body`))}</p>
          </li>
        ))}
      </ol>
      <div className="how-mock-wrap" aria-hidden>
        <div className="how-mock l-glass">
          <div className="how-panel" data-on={active === 1 ? "" : undefined}>
            {["warranty.pdf", "handbook.pdf", "price-list.pdf"].map((name) => (
              <div key={name} className="how-file">
                <span className="how-file-icon">PDF</span>
                <span className="how-file-name">{name}</span>
                <span className="l-pill-active">{t("landing.mock.ready")}</span>
              </div>
            ))}
          </div>
          <div className="how-panel" data-on={active === 2 ? "" : undefined}>
            <p className="l-bubble l-bubble-user">{t("landing.mock.question")}</p>
            <p className="l-bubble">{t("landing.mock.answer")}</p>
          </div>
          <div className="how-panel" data-on={active === 3 ? "" : undefined}>
            <div className="how-source">
              <span className="l-cite">[SOURCE 1]</span>
              <span className="l-chip">warranty.pdf · {t("landing.mock.page")}</span>
            </div>
            <div className="how-page">
              <span />
              <span />
              <span className="how-highlight" />
              <span />
              <span className="short" />
            </div>
          </div>
          <div className="how-panel" data-on={active === 4 ? "" : undefined}>
            <span className="l-pill-active">{t("landing.mock.active")}</span>
            <pre className="l-code-block">{'<script\n  src="…/widget.js"\n  data-key="…"\n  async\n></script>'}</pre>
          </div>
        </div>
      </div>
    </div>
  );
}