import { ArrowUp, CloudOff, Code2, FileSearch, FileText, HardDrive, Languages, Laptop, Plus, type LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { AppLogoMark } from "@/components/layout/app-logo";
import { ThemeToggleButton } from "@/components/layout/theme-toggle";
import { AuthCta } from "@/components/landing/auth-cta";
import { LanguageButton } from "@/components/landing/landing-header";
import { HowSteps } from "@/components/landing/landing-motion";
import { LANDING_SECTIONS } from "@/components/landing/nav";
import { T } from "@/components/landing/t";
import type { MessageKey } from "@/lib/i18n";

const FEATURES: [icon: LucideIcon, key: string][] = [
  [HardDrive, "private"],
  [FileSearch, "citations"],
  [FileText, "pdf"],
  [Code2, "publish"],
  [Languages, "khmer"],
];

const SNIPPET = '<script\n  src="…/widget.js"\n  data-key="…"\n  async\n></script>';

const k = (key: string) => key as MessageKey;
const stagger = (i: number) => ({ "--i": i }) as CSSProperties;

function SectionHead({ id, eyebrow, title, children }: { id: string; eyebrow: MessageKey; title: MessageKey; children?: ReactNode }) {
  return (
    <div className="reveal min-w-0">
      <p className="eyebrow">
        <T k={eyebrow} />
      </p>
      <h2 id={id} className="l-h2">
        <T k={title} />
      </h2>
      {children}
    </div>
  );
}

function FeatureExtra({ name }: { name: string }) {
  if (name === "private")
    return (
      <p className="l-chips" aria-hidden>
        <span className="l-pill-active">
          <T k="landing.mock.active" />
        </span>
        <span className="l-chip">qwen3:8b</span>
        <span className="l-chip">embeddinggemma</span>
      </p>
    );
  if (name === "citations")
    return (
      <p className="l-chips" aria-hidden>
        <span className="l-cite">[SOURCE 1]</span>
        <span className="l-chip">
          <T k="landing.feature.citations.chip" />
        </span>
      </p>
    );
  if (name === "pdf")
    return (
      <p className="l-chips" aria-hidden>
        <span className="l-chip">PDF · 20 MB</span>
      </p>
    );
  if (name === "publish") return <code className="l-code-inline" aria-hidden>{'<script src="…/widget.js" async>'}</code>;
  return (
    <p className="l-chips" aria-hidden>
      <span className="l-chip">EN</span>
      <span className="l-chip">ខ្មែរ</span>
    </p>
  );
}

export function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="l-section">
      <SectionHead id="features-title" eyebrow="landing.features.eyebrow" title="landing.features.title">
        <p className="l-lead">
          <T k="landing.features.intro" />
        </p>
      </SectionHead>
      <ul className="l-bento" data-testid="feature-list">
        {FEATURES.map(([Icon, name], i) => (
          <li key={name} className="l-card l-glass l-lift reveal" style={stagger(i)}>
            <span className="l-icon" aria-hidden>
              <Icon />
            </span>
            <h3 className="l-h3">
              <T k={k(`landing.feature.${name}.title`)} />
            </h3>
            <p className="l-card-body">
              <T k={k(`landing.feature.${name}.body`)} />
            </p>
            <FeatureExtra name={name} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="l-section">
      <SectionHead id="how-title" eyebrow="landing.how.eyebrow" title="landing.how.title" />
      <HowSteps />
    </section>
  );
}

export function Security() {
  return (
    <section id="security" aria-labelledby="security-title" className="l-section">
      <div className="l-privacy">
        <div className="min-w-0">
          <SectionHead id="security-title" eyebrow="landing.security.eyebrow" title="landing.security.title" />
          <dl className="l-facts">
            {["local", "publish", "capacity", "internet"].map((key, i) => (
              <div key={key} className="l-fact l-glass l-lift reveal" style={stagger(i)}>
                <dt className="l-fact-title">
                  <T k={k(`landing.security.${key}.title`)} />
                </dt>
                <dd className="l-fact-body">
                  <T k={k(`landing.security.${key}.body`)} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <figure className="l-diagram l-glass reveal">
          <div className="l-diagram-machine">
            <p className="l-diagram-label">
              <Laptop aria-hidden />
              <T k="landing.privacy.computer" />
            </p>
            <ul className="l-diagram-nodes" aria-hidden>
              {["PDF", "Ollama", "ChromaDB", "SQLite"].map((node) => (
                <li key={node}>{node}</li>
              ))}
            </ul>
          </div>
          <p className="l-diagram-cloud">
            <CloudOff aria-hidden />
            <T k="landing.privacy.cloud" />
          </p>
          <figcaption className="l-diagram-caption">
            <T k="landing.privacy.diagram" />
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

export function Embed() {
  return (
    <section id="embed" aria-labelledby="embed-title" className="l-section">
      <SectionHead id="embed-title" eyebrow="landing.embed.eyebrow" title="landing.embed.title">
        <p className="l-lead">
          <T k="landing.embed.body" />
        </p>
      </SectionHead>
      <div className="l-embed">
        <div className="l-code reveal">
          <p className="l-code-bar">
            <span aria-hidden />
            <span aria-hidden />
            <span aria-hidden />
            <T k="landing.embed.code" />
          </p>
          <pre className="l-code-block">{SNIPPET}</pre>
        </div>
        <figure className="l-widget l-glass reveal" style={stagger(1)}>
          <figcaption className="sr-only">
            <T k="landing.embed.widget.label" />
          </figcaption>
          <div className="l-widget-head">
            <AppLogoMark className="size-7" />
            <strong>
              <T k="landing.embed.widget.title" />
            </strong>
            <span className="l-pill-active">
              <T k="landing.mock.active" />
            </span>
          </div>
          <div className="l-widget-body">
            <p className="l-bubble l-bubble-user">
              <T k="landing.embed.widget.q" />
            </p>
            <p className="l-bubble">
              <T k="landing.embed.widget.a" />
            </p>
          </div>
          <div className="l-widget-input" aria-hidden>
            <T k="landing.embed.widget.input" />
            <span className="l-widget-send">
              <ArrowUp />
            </span>
          </div>
        </figure>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="l-section">
      <div className="l-faq-grid">
        <SectionHead id="faq-title" eyebrow="landing.faq.eyebrow" title="landing.faq.title" />
        <div className="l-faq" data-testid="faq">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <details key={n} className="l-faq-item l-glass">
              <summary className="l-faq-q">
                <T k={k(`landing.faq.q${n}`)} />
                <span className="l-faq-icon" aria-hidden>
                  <Plus />
                </span>
              </summary>
              <p className="l-faq-a">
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
    <section aria-labelledby="final-title" className="l-section">
      <div className="l-final reveal">
        <h2 id="final-title" className="l-final-title">
          <T k="landing.final.title" />
        </h2>
        <p className="l-final-body">
          <T k="landing.final.body" />
        </p>
        <div className="l-final-actions">
          <AuthCta size="lg" arrow register pill="light" />
          <a href="#faq" className="l-btn l-btn-ghost">
            <T k="landing.cta.faq" />
          </a>
        </div>
      </div>
    </section>
  );
}

export function LandingFooter() {
  return (
    <footer className="l-footer-wrap">
      <div className="l-footer l-glass">
        <div className="min-w-0">
          <p className="l-footer-brand">
            <AppLogoMark className="size-7" />
            អក្ខរា
          </p>
          <p className="l-footer-note">
            <T k="landing.footer.tagline" />
          </p>
          <p className="l-footer-note">
            <T k="landing.footer.note" />
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="l-footer-links">
            {LANDING_SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`}>
                  <T k={label} />
                </a>
              </li>
            ))}
            <li>
              <a href="#main">
                <T k="landing.footer.top" />
              </a>
            </li>
          </ul>
        </nav>
        <div className="l-footer-tools">
          <LanguageButton />
          <ThemeToggleButton />
        </div>
      </div>
    </footer>
  );
}