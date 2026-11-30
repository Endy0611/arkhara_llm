"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";

const CITATION = /\[SOURCE\s+(\d+)\]/gi;
const CITATION_HREF = "#source-";

/** Turn [SOURCE n] into links we render as citation buttons. Only backend-provided labels become clickable. */
export function linkCitations(text: string, validLabels: Set<number>): string {
  return text.replace(CITATION, (match, n: string) =>
    validLabels.has(Number(n)) ? `[SOURCE ${n}](${CITATION_HREF}${n})` : match,
  );
}

export function safeHttpUrl(href: string | undefined): URL | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export function Markdown({
  content,
  validLabels,
  onCitation,
}: {
  content: string;
  validLabels: Set<number>;
  onCitation?: (label: number) => void;
}) {
  const components: Components = {
    a({ href, children }) {
      if (href?.startsWith(CITATION_HREF)) {
        const label = Number(href.slice(CITATION_HREF.length));
        return (
          <button
            type="button"
            onClick={() => onCitation?.(label)}
            className="mx-0.5 inline-flex items-center rounded bg-primary/15 px-1.5 py-0.5 align-baseline font-mono text-[0.7rem] font-semibold text-primary hover:bg-primary/25 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            aria-label={`Open source ${label}`}
          >
            {label}
          </button>
        );
      }
      // Model output can be steered by document text: only http(s) links, and always show the real URL
      // so a crafted link cannot hide where it sends data.
      const url = safeHttpUrl(href);
      if (!url) return <span>{children}</span>;
      return (
        <a href={url.href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-2">
          {children}
          <span className="ml-1 text-xs text-muted-foreground">({url.host})</span>
        </a>
      );
    },
    img() {
      return null; // never load remote images from model output
    },
  };
  return (
    <div className="markdown prose-sm max-w-none space-y-3 text-sm leading-relaxed [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.8rem] [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:rounded-lg [&_pre]:border [&_pre]:bg-muted/50 [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_ul]:list-disc [&_ul]:pl-5 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={components}>
        {linkCitations(content, validLabels)}
      </ReactMarkdown>
    </div>
  );
}
