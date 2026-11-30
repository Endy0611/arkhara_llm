import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

import { linkCitations, Markdown } from "@/components/chat/markdown";
import { MessageItem } from "@/components/chat/message-item";
import { renderWithProviders } from "@/test/utils";

const SOURCE = {
  label: 1,
  rank: 1,
  document_id: "d",
  document_name: "java.pdf",
  chunk_id: "c",
  page_number: 3,
  cosine_distance: 0.2,
  cited: true,
};

describe("citations", () => {
  it("links only backend-provided labels", () => {
    expect(linkCitations("A [SOURCE 1] B [SOURCE 9]", new Set([1]))).toBe("A [SOURCE 1](#source-1) B [SOURCE 9]");
  });

  it("renders citation buttons that open the source", async () => {
    const onCitation = vi.fn();
    renderWithProviders(<Markdown content="Answer [SOURCE 1]." validLabels={new Set([1])} onCitation={onCitation} />);
    await userEvent.click(screen.getByRole("button", { name: "Open source 1" }));
    expect(onCitation).toHaveBeenCalledWith(1);
  });

  it("shows the host of model links and drops non-http links", () => {
    const { container } = renderWithProviders(
      <Markdown content="[docs](https://example.com/x?q=secret) and [rel](/local)" validLabels={new Set()} />,
    );
    const links = container.querySelectorAll("a");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent("docs(example.com)");
    expect(screen.getByText("rel").closest("a")).toBeNull();
  });

  it("renders code blocks and never renders raw HTML", () => {
    const { container } = renderWithProviders(
      <Markdown content={"```python\nprint('x')\n```\n\n<script>alert(1)</script>"} validLabels={new Set()} />,
    );
    expect(container.querySelector("pre code")).not.toBeNull();
    expect(container.querySelector("script")).toBeNull();
  });
});

describe("MessageItem", () => {
  const base = {
    id: "m1",
    role: "ASSISTANT" as const,
    content: "DI explained [SOURCE 1].",
    status: "COMPLETE" as const,
    errorCode: null,
    sources: [SOURCE],
    model: "qwen3:8b",
  };

  it("shows sources, copy, regenerate and inspect actions", async () => {
    const onRegenerate = vi.fn();
    const onInspect = vi.fn();
    renderWithProviders(<MessageItem message={base} onRegenerate={onRegenerate} onInspect={onInspect} />);
    expect(screen.getByText("java.pdf")).toBeInTheDocument();
    expect(screen.getByText("p. 3")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /regenerate/i }));
    expect(onRegenerate).toHaveBeenCalledWith("m1");
    await userEvent.click(screen.getByRole("button", { name: /inspect retrieval/i }));
    expect(onInspect).toHaveBeenCalledWith("m1");
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });

  it("shows the cancelled and failed notes", () => {
    const { rerender } = renderWithProviders(<MessageItem message={{ ...base, status: "CANCELLED" }} />);
    expect(screen.getByText(/Generation stopped/)).toBeInTheDocument();
    rerender(<MessageItem message={{ ...base, status: "FAILED", errorCode: "OLLAMA_UNAVAILABLE" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Ollama");
  });

  it("hides actions while streaming", () => {
    renderWithProviders(<MessageItem message={{ ...base, status: "GENERATING" }} streaming />);
    expect(screen.queryByRole("button", { name: /regenerate/i })).not.toBeInTheDocument();
  });
});
