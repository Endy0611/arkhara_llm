"use client";

import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/kantumruy-pro";
import "@fontsource-variable/noto-sans-khmer";
import "@fontsource/moul/khmer-400.css";
import "./landing.css";

import { Fragment, useEffect, useRef } from "react";

import manifestJson from "@/public/frames/hero/manifest.json";
import { AuthCta } from "@/components/landing/auth-cta";
import { POSTERS, shouldScrub, tryParseManifest, type Chapter } from "@/components/landing/frame-player";
import { startScrubber } from "@/components/landing/frame-runtime";
import { useI18n, type MessageKey } from "@/lib/i18n";

type ChapterId = "hero" | "ingest" | "chunk" | "retrieve" | "answer" | "publish";

const COPY: Record<ChapterId, [eyebrow: MessageKey, title: MessageKey, body: MessageKey]> = {
  hero: ["landing.chapter.hero.eyebrow", "landing.chapter.hero.title", "landing.chapter.hero.body"],
  ingest: ["landing.chapter.ingest.eyebrow", "landing.chapter.ingest.title", "landing.chapter.ingest.body"],
  chunk: ["landing.chapter.chunk.eyebrow", "landing.chapter.chunk.title", "landing.chapter.chunk.body"],
  retrieve: ["landing.chapter.retrieve.eyebrow", "landing.chapter.retrieve.title", "landing.chapter.retrieve.body"],
  answer: ["landing.chapter.answer.eyebrow", "landing.chapter.answer.title", "landing.chapter.answer.body"],
  publish: ["landing.chapter.publish.eyebrow", "landing.chapter.publish.title", "landing.chapter.publish.body"],
};

const MANIFEST = tryParseManifest(manifestJson);

const FALLBACK_CHAPTERS: Chapter[] = (Object.keys(COPY) as ChapterId[]).map((id, i, all) => ({
  id,
  from: i / all.length,
  to: (i + 1) / all.length,
}));

export const STORY_CHAPTERS: Chapter[] = (MANIFEST?.chapters ?? FALLBACK_CHAPTERS).filter((c) => c.id in COPY);

function prefersStatic(): boolean {
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !shouldScrub({ reducedMotion, saveData: connection?.saveData === true });
}

/**
 * The scroll-scrubbed 3D story: a sticky canvas inside a 500svh track, with each chapter as a real heading and
 * paragraph over it. Reduced motion, save-data, no JavaScript or a broken manifest give the static stacked story.
 */
export function ScrollStory() {
  const { t } = useI18n();
  const rootRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chaptersRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !trackRef.current || !stageRef.current || !canvasRef.current || !chaptersRef.current) return;
    if (!MANIFEST || prefersStatic()) {
      root.dataset.mode = "static";
      return;
    }
    const chapterEls = Array.from(chaptersRef.current.querySelectorAll<HTMLElement>("[data-chapter]"));
    const stop = startScrubber({
      manifest: { ...MANIFEST, chapters: STORY_CHAPTERS },
      root,
      track: trackRef.current,
      stage: stageRef.current,
      canvas: canvasRef.current,
      chapters: chapterEls,
      actions: root.querySelector<HTMLElement>("[data-story-actions]"),
    });
    if (!stop) {
      root.dataset.mode = "static";
      return;
    }
    root.dataset.mode = "scrub";
    // Chapter rail: mirrors the active chapter, purely decorative.
    const rail = railRef.current;
    const observer = new MutationObserver(() => {
      const p = Number(root.dataset.progress ?? 0);
      const active = STORY_CHAPTERS.findIndex((c, i) => p < c.to || i === STORY_CHAPTERS.length - 1);
      rail?.querySelectorAll("span").forEach((s, i) => s.toggleAttribute("data-on", i === active));
    });
    observer.observe(root, { attributes: true, attributeFilter: ["data-progress"] });
    return () => {
      observer.disconnect();
      stop();
    };
  }, []);

  return (
    <section
      ref={rootRef}
      id="story"
      aria-label={t("landing.story.label")}
      className="story"
      data-testid="scroll-story"
      data-frame-index="0"
      data-progress="0.000"
    >
      <div ref={trackRef} className="story-track">
        <div ref={stageRef} className="story-stage">
          <picture className="story-poster">
            <source media="(min-width: 768px) and (orientation: landscape)" srcSet={POSTERS.desktop} />
            <img src={POSTERS.mobile} alt="" width={720} height={1280} fetchPriority="high" decoding="async" />
          </picture>
          <canvas ref={canvasRef} className="story-canvas" aria-hidden />
          <div className="story-tint" aria-hidden />
          <div className="story-shade" aria-hidden />
          <div ref={chaptersRef} className="story-chapters">
            {STORY_CHAPTERS.map((chapter, i) => {
              const [eyebrow, title, body] = COPY[chapter.id as ChapterId];
              const Heading = i === 0 ? "h1" : "h2";
              // The hero headline breaks after each sentence; the last line gets the accent gradient.
              const titleText = t(title);
              const lines = i === 0 ? titleText.split(/(?<=[.។])\s+/) : [titleText];
              return (
                <article key={chapter.id} className="chapter" data-chapter={chapter.id} aria-labelledby={`chapter-${chapter.id}`}>
                  {i === 0 ? (
                    <p className="story-wordmark" aria-hidden>
                      អក្ខ<span>រា</span>
                    </p>
                  ) : null}
                  <div className="chapter-head">
                    <p className="eyebrow">{t(eyebrow)}</p>
                    <Heading id={`chapter-${chapter.id}`} className="chapter-title">
                      {lines.map((line, j) => (
                        <Fragment key={j}>
                          {j > 0 ? " " : null}
                          <span className="title-line">{line}</span>
                        </Fragment>
                      ))}
                    </Heading>
                  </div>
                  <div className="chapter-body">
                    <p className="chapter-text">{t(body)}</p>
                    {i === 0 ? (
                      <div className="chapter-actions" data-story-actions>
                        <AuthCta size="lg" arrow register pill="primary" />
                        <a href="#how" className="l-btn l-btn-glass">
                          {t("landing.cta.how")}
                        </a>
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
          <div ref={railRef} className="story-rail" aria-hidden>
            {STORY_CHAPTERS.map((c, i) => (
              <span key={c.id} data-on={i === 0 ? "" : undefined} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}