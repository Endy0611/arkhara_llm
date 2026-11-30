import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/actions/retrieval.action", () => ({ getRetrievalAction: vi.fn() }));

import { getRetrievalAction } from "@/actions/retrieval.action";
import { RetrievalInspector } from "@/components/retrieval/retrieval-inspector";
import { renderWithProviders } from "@/test/utils";
import type { RetrievalInfo } from "@/types/conversation";

const INFO: RetrievalInfo = {
  message_id: "m1",
  question: "What is an interface?",
  embedding_model: "embeddinggemma",
  top_k: 3,
  retrieved_count: 1,
  retrieval_duration_ms: 42,
  similarity_metric: "cosine",
  distance_note: "Raw cosine distance from ChromaDB. Lower means a closer match.",
  document_scope: "all",
  document_ids: [],
  chunks: [
    {
      rank: 1,
      label: 1,
      chunk_id: "doc_page0024_chunk0001",
      document_id: "doc",
      document_name: "Java OOP.pdf",
      page_number: 24,
      cosine_distance: 0.18,
      content: "An interface defines a contract that implementing classes must follow.",
      embedding_model: "embeddinggemma",
      cited: true,
    },
  ],
};

describe("RetrievalInspector (spec Part 10)", () => {
  it("shows query info and chunk details with the raw cosine distance", async () => {
    vi.mocked(getRetrievalAction).mockResolvedValue({ success: true, data: INFO, error: null });
    renderWithProviders(<RetrievalInspector messageId="m1" onOpenChange={() => {}} />);
    expect(await screen.findByText("What is an interface?")).toBeInTheDocument();
    expect(screen.getByText("embeddinggemma")).toBeInTheDocument();
    expect(screen.getByText("42 ms")).toBeInTheDocument();
    expect(screen.getByText("Java OOP.pdf")).toBeInTheDocument();
    expect(screen.getByText("Page 24")).toBeInTheDocument();
    expect(screen.getByText("0.1800")).toBeInTheDocument();
    expect(screen.getByText("Rank 1")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/confidence|similarity score|probability/i)).not.toBeInTheDocument();
  });

  it("expands and collapses chunk text", async () => {
    vi.mocked(getRetrievalAction).mockResolvedValue({ success: true, data: INFO, error: null });
    renderWithProviders(<RetrievalInspector messageId="m1" onOpenChange={() => {}} />);
    const toggle = await screen.findByRole("button", { name: /show full chunk/i });
    await userEvent.click(toggle);
    expect(screen.getByRole("button", { name: /collapse/i })).toBeInTheDocument();
  });

  it("shows how hybrid search found each chunk", async () => {
    const chunk = { ...INFO.chunks[0], match_type: "keyword" as const };
    vi.mocked(getRetrievalAction).mockResolvedValue({ success: true, data: { ...INFO, chunks: [chunk] }, error: null });
    renderWithProviders(<RetrievalInspector messageId="m1" onOpenChange={() => {}} />);
    expect(await screen.findByText("Keyword match")).toBeInTheDocument();
  });

  it("shows the real PDF page with the chunk highlighted when View page is clicked", async () => {
    vi.mocked(getRetrievalAction).mockResolvedValue({ success: true, data: INFO, error: null });
    renderWithProviders(<RetrievalInspector messageId="m1" onOpenChange={() => {}} />);
    expect(screen.queryByRole("img", { hidden: true })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: /view page/i }));
    expect(screen.getByRole("img", { hidden: true })).toHaveAttribute(
      "src",
      expect.stringContaining("/api/documents/doc/pages/24?chunk_id=doc_page0024_chunk0001"),
    );
    expect(screen.getByRole("button", { name: /hide page/i })).toBeInTheDocument();
  });

  it("shows an empty state when no chunks were retrieved", async () => {
    vi.mocked(getRetrievalAction).mockResolvedValue({
      success: true,
      data: { ...INFO, retrieved_count: 0, chunks: [] },
      error: null,
    });
    renderWithProviders(<RetrievalInspector messageId="m1" onOpenChange={() => {}} />);
    expect(await screen.findByText("No chunks retrieved")).toBeInTheDocument();
  });

  it("shows an error state", async () => {
    vi.mocked(getRetrievalAction).mockResolvedValue({
      success: false,
      data: null,
      error: { code: "MESSAGE_NOT_FOUND", message: "Message not found.", details: null },
    });
    renderWithProviders(<RetrievalInspector messageId="m1" onOpenChange={() => {}} />);
    expect(await screen.findByText("Message not found.")).toBeInTheDocument();
  });

  it("renders nothing when closed", () => {
    renderWithProviders(<RetrievalInspector messageId={null} onOpenChange={() => {}} />);
    expect(screen.queryByText("Retrieval Inspector")).not.toBeInTheDocument();
  });
});
