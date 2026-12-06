import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("@/actions/bot.action", () => ({ setBotDocumentsAction: vi.fn() }));
vi.mock("@/actions/document.action", () => ({ listDocumentsAction: vi.fn() }));

import { setBotDocumentsAction } from "@/actions/bot.action";
import { listDocumentsAction } from "@/actions/document.action";
import { KnowledgeTab } from "@/components/studio/knowledge-tab";
import { queryKeys } from "@/lib/query";
import { BOT_ID, DOC_A, DOC_B, DOC_C, err, makeBot, makeDoc, ok } from "@/test/bot";
import { renderWithProviders } from "@/test/utils";

const DOCS = [makeDoc(DOC_A, "handbook.pdf"), makeDoc(DOC_B, "pricing.pdf"), makeDoc(DOC_C, "draft.pdf", "PROCESSING")];

function mockDocs() {
  vi.mocked(listDocumentsAction).mockResolvedValue(
    ok({ items: DOCS, total: 3, page: 1, size: 100, counts: { total: 3, ready: 2, processing: 1, failed: 0, outdated: 0 } }) as never,
  );
}

beforeEach(() => vi.clearAllMocks());

describe("KnowledgeTab", () => {
  it("lists Ready documents and shows the others as disabled", async () => {
    mockDocs();
    renderWithProviders(<KnowledgeTab bot={makeBot({ document_ids: [DOC_A] })} />);
    expect(await screen.findByRole("checkbox", { name: /handbook\.pdf/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /pricing\.pdf/ })).not.toBeChecked();
    const processing = screen.getByRole("checkbox", { name: /draft\.pdf/ });
    expect(processing).toBeDisabled();
    expect(screen.getByText("Processing")).toBeInTheDocument();
    expect(screen.getByText("1 of 100 selected")).toBeInTheDocument();
  });

  it("filters by filename", async () => {
    mockDocs();
    renderWithProviders(<KnowledgeTab bot={makeBot()} />);
    await screen.findByRole("checkbox", { name: /handbook\.pdf/ });
    await userEvent.type(screen.getByRole("textbox", { name: "Search documents" }), "pric");
    expect(screen.queryByRole("checkbox", { name: /handbook\.pdf/ })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /pricing\.pdf/ })).toBeInTheDocument();
    await userEvent.clear(screen.getByRole("textbox", { name: "Search documents" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Search documents" }), "zzz");
    expect(screen.getByText("No documents match your search.")).toBeInTheDocument();
  });

  it("saves the chosen documents and updates the cached bot", async () => {
    mockDocs();
    const saved = makeBot({ document_ids: [DOC_A, DOC_B] });
    vi.mocked(setBotDocumentsAction).mockResolvedValue(ok(saved) as never);
    const { client } = renderWithProviders(<KnowledgeTab bot={makeBot({ document_ids: [DOC_A] })} />);

    const save = await screen.findByRole("button", { name: "Save documents" });
    expect(save).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: /pricing\.pdf/ }));
    expect(save).toBeEnabled();
    await userEvent.click(save);

    await waitFor(() => expect(setBotDocumentsAction).toHaveBeenCalledWith(BOT_ID, [DOC_A, DOC_B]));
    await waitFor(() => expect(client.getQueryData(queryKeys.bot(BOT_ID))).toEqual(saved));
  });

  it("drops attached documents that are no longer Ready when saving", async () => {
    mockDocs();
    vi.mocked(setBotDocumentsAction).mockResolvedValue(ok(makeBot({ document_ids: [DOC_A] })) as never);
    renderWithProviders(<KnowledgeTab bot={makeBot({ document_ids: [DOC_A, DOC_C] })} />);
    expect(await screen.findByText(/1 attached document\(s\) are no longer Ready/)).toBeInTheDocument();
    // Toggle off and on again so the form is dirty without changing the Ready selection.
    await userEvent.click(screen.getByRole("checkbox", { name: /handbook\.pdf/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: /handbook\.pdf/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save documents" }));
    await waitFor(() => expect(setBotDocumentsAction).toHaveBeenCalledWith(BOT_ID, [DOC_A]));
  });

  it("selects every shown document and clears them", async () => {
    mockDocs();
    renderWithProviders(<KnowledgeTab bot={makeBot()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Select shown" }));
    expect(screen.getByRole("checkbox", { name: /handbook\.pdf/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /pricing\.pdf/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /draft\.pdf/ })).not.toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("checkbox", { name: /handbook\.pdf/ })).not.toBeChecked();
  });

  it("has an empty state without Ready documents and an error state with retry", async () => {
    vi.mocked(listDocumentsAction).mockResolvedValueOnce(err("BACKEND_UNAVAILABLE") as never);
    vi.mocked(listDocumentsAction).mockResolvedValue(
      ok({ items: [makeDoc(DOC_C, "draft.pdf", "PROCESSING")], total: 1, page: 1, size: 100, counts: {} }) as never,
    );
    renderWithProviders(<KnowledgeTab bot={makeBot()} />);
    await userEvent.click(await screen.findByRole("button", { name: /retry/i }));
    expect(await screen.findByText("No Ready documents")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Documents" })).toHaveAttribute("href", "/documents");
  });
});