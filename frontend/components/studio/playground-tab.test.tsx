import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("@/actions/conversation.action", () => ({ cancelGenerationAction: vi.fn() }));
vi.mock("@/actions/retrieval.action", () => ({ getRetrievalAction: vi.fn() }));

import { getRetrievalAction } from "@/actions/retrieval.action";
import { PlaygroundTab } from "@/components/studio/playground-tab";
import { BOT_ID, DOC_A, makeBot } from "@/test/bot";
import { frame, renderWithProviders, sseResponse } from "@/test/utils";

const SOURCE = {
  label: 1,
  rank: 1,
  document_id: DOC_A,
  document_name: "handbook.pdf",
  chunk_id: "chunk-1",
  page_number: 3,
  cosine_distance: 0.21,
  cited: true,
};

function answer(text: string, messageId: string, conversationId = "conv-1") {
  return sseResponse([
    frame("metadata", { message_id: messageId, user_message_id: "u", conversation_id: conversationId, retrieval_count: 1, model: "qwen3:8b" }),
    frame("token", { content: text }),
    frame("sources", { items: [SOURCE] }),
    frame("done", { status: "COMPLETE", content: text, invalid_citations: [] }),
  ]);
}

const bot = makeBot({ document_ids: [DOC_A], suggested_questions: ["How do I reset my password?"] });
const bodyOf = (fetchMock: ReturnType<typeof vi.fn>, call: number) =>
  JSON.parse((fetchMock.mock.calls[call][1] as RequestInit).body as string);

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe("PlaygroundTab", () => {
  it("asks through the playground route and keeps the conversation id for follow-ups", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(answer("Reset it in Settings.", "m1")).mockResolvedValueOnce(answer("Yes, twice a year.", "m2"));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<PlaygroundTab bot={bot} unsavedChanges={false} />);

    await userEvent.type(screen.getByRole("textbox", { name: "Ask the bot a question..." }), "How do I reset it?{enter}");
    expect(await screen.findByText("Reset it in Settings.")).toBeInTheDocument();
    expect(screen.getByText("How do I reset it?")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/bots/${BOT_ID}/playground`);
    expect(bodyOf(fetchMock, 0)).toEqual({ question: "How do I reset it?" });
    expect(screen.getByText("handbook.pdf")).toBeInTheDocument();

    await userEvent.type(screen.getByRole("textbox", { name: "Ask the bot a question..." }), "Can I change it later?{enter}");
    expect(await screen.findByText("Yes, twice a year.")).toBeInTheDocument();
    expect(bodyOf(fetchMock, 1)).toEqual({ question: "Can I change it later?", conversation_id: "conv-1" });
    // Both turns stay on screen.
    expect(screen.getByText("Reset it in Settings.")).toBeInTheDocument();
  });

  it("opens the retrieval inspector for an answer and has no regenerate button", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(answer("Reset it in Settings.", "m1")));
    vi.mocked(getRetrievalAction).mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<PlaygroundTab bot={bot} unsavedChanges={false} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Ask the bot a question..." }), "Hi{enter}");
    await screen.findByText("Reset it in Settings.");
    expect(screen.queryByRole("button", { name: /Regenerate/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Inspect retrieval/ }));
    expect(await screen.findByText("Retrieval Inspector")).toBeInTheDocument();
    await waitFor(() => expect(getRetrievalAction).toHaveBeenCalledWith("m1"));
  });

  it("starts a new conversation without a conversation id", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(answer("First answer.", "m1")).mockResolvedValueOnce(answer("Second answer.", "m2", "conv-2"));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<PlaygroundTab bot={bot} unsavedChanges={false} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Ask the bot a question..." }), "One{enter}");
    await screen.findByText("First answer.");

    await userEvent.click(screen.getByRole("button", { name: "New conversation" }));
    expect(screen.queryByText("First answer.")).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Ask the bot a question..." }), "Two{enter}");
    await screen.findByText("Second answer.");
    expect(bodyOf(fetchMock, 1)).toEqual({ question: "Two" });
  });

  it("sends a suggested question when it is clicked", async () => {
    const fetchMock = vi.fn().mockResolvedValue(answer("Done.", "m1"));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<PlaygroundTab bot={bot} unsavedChanges={false} />);
    expect(screen.getByText("Hi! Ask me anything about the handbook.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "How do I reset my password?" }));
    await screen.findByText("Done.");
    expect(bodyOf(fetchMock, 0).question).toBe("How do I reset my password?");
  });

  it("shows a failed answer with the backend error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: { code: "MODEL_NOT_FOUND", message: "" } }, { status: 422 })));
    renderWithProviders(<PlaygroundTab bot={bot} unsavedChanges={false} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Ask the bot a question..." }), "Hi{enter}");
    expect(await screen.findByText("The selected model is not installed in Ollama.")).toBeInTheDocument();
  });

  it("is disabled with an explanation when the bot has no documents", () => {
    renderWithProviders(<PlaygroundTab bot={makeBot()} unsavedChanges={false} />);
    expect(screen.getByText(/Add at least one Ready document in the Knowledge tab/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Ask the bot a question..." })).toBeDisabled();
  });

  it("warns that it uses the saved bot when there are unsaved changes", () => {
    renderWithProviders(<PlaygroundTab bot={bot} unsavedChanges />);
    expect(screen.getByText(/uses the saved version of the bot/)).toBeInTheDocument();
  });
});