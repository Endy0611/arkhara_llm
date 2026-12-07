import { Code2, FileSearch, HardDrive, Languages, Search, Wrench, type LucideIcon } from "lucide-react";

import { AppLogoMark } from "@/components/layout/app-logo";
import { AuthCta } from "@/components/landing/auth-cta";
import { LANDING_SECTIONS } from "@/components/landing/nav";
import { T } from "@/components/landing/t";
import type { MessageKey } from "@/lib/i18n";

const FEATURES: [icon: LucideIcon, key: string][] = [
  [HardDrive, "private"],
  [FileSearch, "citations"],
  [Search, "hybrid"],
  [Languages, "khmer"],
  [Wrench, "tools"],
  [Code2, "publish"],
];

const k = (key: string) => key as MessageKey;

function SectionHead({ id, eyebrow, title, children }: { id: string; eyebrow: MessageKey; title: MessageKey; children?: React.ReactNode }) {
  return (
    <div className="reveal min-w-0">
      <p className="eyebrow text-primary">
        <T k={eyebrow} />
      </p>
      <h2 id={id} className="mt-3 text-[clamp(2rem,1.4rem+2.4vw,3.25rem)] leading-[1.08] font-semibold text-balance">
        <T k={title} />
      </h2>
      {children}
    </div>
  );
}

export function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="mx-auto w-full max-w-7xl px-4 py-24 sm:px-6 lg:py-32">
      <div className="grid gap-12 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:gap-20">
        <div className="self-start lg:sticky lg:top-28">
          <SectionHead id="features-title" eyebrow="landing.features.eyebrow" title="landing.features.title">
            <p className="mt-5 max-w-md text-muted-foreground leading-relaxed">
              <T k="landing.features.intro" />
            </p>
          </SectionHead>
        </div>
        <ul className="divide-y border-y" data-testid="feature-list">
          {FEATURES.map(([Icon, key]) => (
            <li key={key} className="reveal grid gap-4 py-7 sm:grid-cols-[2.75rem_minmax(0,1fr)] sm:gap-6 sm:py-8">
              <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary" aria-hidden>
                <Icon className="size-5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-lg font-semibold">
                  <T k={k(`landing.feature.${key}.title`)} />
                </h3>
                <p className="mt-2 max-w-2xl text-muted-foreground leading-relaxed">
                  <T k={k(`landing.feature.${key}.body`)} />
                </p>
                {key === "citations" ? (
                  <p className="mt-4 flex flex-wrap items-center gap-2 text-xs font-medium" aria-hidden>
                    <span className="rounded-md bg-highlight/15 px-2 py-1 font-mono text-highlight-foreground">[SOURCE 1]</span>
                    <span className="rounded-md border px-2 py-1">
                      <T k="landing.feature.citations.chip" />
                    </span>
                  </p>
                ) : null}
                {key === "publish" ? (
                  <code className="mt-4 block overflow-x-auto rounded-lg border bg-muted/60 px-3 py-2 font-mono text-xs text-muted-foreground" aria-hidden>
                    {'<script src="…/widget.js" data-key="…" async></script>'}
                  </code>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="border-y bg-muted/40">
      <div className="mx-auto w-full max-w-7xl px-4 py-24 sm:px-6 lg:py-36">
        <SectionHead id="how-title" eyebrow="landing.how.eyebrow" title="landing.how.title" />
        <ol className="mt-16 grid gap-12 md:grid-cols-3 md:gap-10">
          {[1, 2, 3].map((n) => (
            <li key={n} className="reveal min-w-0 border-t border-foreground/15 pt-6">
              <span className="block font-mono text-sm text-primary" aria-hidden>
                0{n}
              </span>
              <h3 className="mt-6 text-2xl font-semibold">
                <T k={k(`landing.how.step${n}.title`)} />
              </h3>
              <p className="mt-3 text-muted-foreground leading-relaxed">
                <T k={k(`landing.how.step${n}.body`)} />
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Security() {
  return (
    <section id="security" aria-labelledby="security-title" className="mx-auto w-full max-w-7xl px-4 py-24 sm:px-6 lg:py-32">
      <SectionHead id="security-title" eyebrow="landing.security.eyebrow" title="landing.security.title" />
      <dl className="mt-12 grid overflow-hidden rounded-2xl border bg-card sm:grid-cols-2">
        {["local", "publish", "capacity", "internet"].map((key, i) => (
          <div
            key={key}
            className={`reveal min-w-0 p-6 sm:p-8 ${i > 0 ? "border-t" : ""} ${i === 1 ? "sm:border-t-0" : ""} ${i % 2 === 1 ? "sm:border-l" : ""}`}
          >
            <dt className="font-semibold">
              <T k={k(`landing.security.${key}.title`)} />
            </dt>
            <dd className="mt-2 text-muted-foreground leading-relaxed">
              <T k={k(`landing.security.${key}.body`)} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="mx-auto w-full max-w-7xl px-4 pb-24 sm:px-6 lg:pb-32">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:gap-20">
        <SectionHead id="faq-title" eyebrow="landing.faq.eyebrow" title="landing.faq.title" />
        <div className="divide-y border-y" data-testid="faq">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <details key={n} className="group py-1">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-md py-4 text-left text-[1.05rem] font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                <T k={k(`landing.faq.q${n}`)} />
                <span className="text-xl leading-none text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="max-w-2xl pb-5 text-muted-foreground leading-relaxed">
                <T k={k(`landing.faq.a${n}`)} />
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section aria-labelledby="final-title" className="app-backdrop border-t">
      <div className="reveal mx-auto flex w-full max-w-3xl flex-col items-center px-4 py-28 text-center sm:px-6 lg:py-36">
        <AppLogoMark className="size-11" />
        <h2 id="final-title" className="mt-8 text-[clamp(2.25rem,1.5rem+3vw,3.75rem)] leading-[1.05] font-semibold text-balance">
          <T k="landing.final.title" />
        </h2>
        <p className="mt-5 max-w-lg text-lg text-muted-foreground">
          <T k="landing.final.body" />
        </p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <AuthCta size="lg" arrow register />
          <a
            href="#faq"
            className="inline-flex h-11 items-center rounded-xl border bg-background px-5 text-[0.95rem] font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <T k="landing.cta.faq" />
          </a>
        </div>
      </div>
    </section>
  );
}

export function LandingFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-12 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2.5 font-semibold">
            <AppLogoMark className="size-7" />
            អក្ខរា
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            <T k="landing.footer.tagline" />
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            <T k="landing.footer.note" />
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {LANDING_SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
                  <T k={label} />
                </a>
              </li>
            ))}
            <li>
              <a href="#main" className="rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
                <T k="landing.footer.top" />
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}