import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("@/actions/bot.action", () => ({
  getBotAction: vi.fn(),
  updateBotAction: vi.fn(),
  setBotDocumentsAction: vi.fn(),
  setBotStatusAction: vi.fn(),
  setBotOriginsAction: vi.fn(),
  createBotKeyAction: vi.fn(),
  revokeBotKeyAction: vi.fn(),
  getBotEmbedAction: vi.fn(),
  getBotStatsAction: vi.fn(),
  listBotConversationsAction: vi.fn(),
  getBotConversationMessagesAction: vi.fn(),
}));
vi.mock("@/actions/document.action", () => ({ listDocumentsAction: vi.fn() }));
vi.mock("@/actions/system.action", () => ({ getModelsAction: vi.fn() }));
vi.mock("@/actions/conversation.action", () => ({ cancelGenerationAction: vi.fn() }));
vi.mock("@/actions/retrieval.action", () => ({ getRetrievalAction: vi.fn() }));

import { getBotAction, updateBotAction } from "@/actions/bot.action";
import { listDocumentsAction } from "@/actions/document.action";
import { getModelsAction } from "@/actions/system.action";
import { BotDetailView } from "@/components/studio/bot-detail-view";
import { toast } from "@/lib/toast";
import { BOT_ID, err, makeBot, ok } from "@/test/bot";
import { renderWithProviders } from "@/test/utils";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listDocumentsAction).mockResolvedValue(
    ok({ items: [], total: 0, page: 1, size: 100, counts: { total: 0, ready: 0, processing: 0, failed: 0, outdated: 0 } }) as never,
  );
  vi.mocked(getModelsAction).mockResolvedValue(
    ok({
      models: [
        { name: "qwen3:8b", size_bytes: null, modified_at: null, family: null, parameter_size: null },
        { name: "gemma3:4b", size_bytes: null, modified_at: null, family: null, parameter_size: null },
      ],
      chat_model: "qwen3:8b",
      embedding_model: "embeddinggemma",
    }) as never,
  );
});

async function openBehavior() {
  renderWithProviders(<BotDetailView botId={BOT_ID} />);
  await userEvent.click(await screen.findByRole("tab", { name: /Behavior/ }));
  return screen.findByLabelText("Name");
}

describe("BotDetailView", () => {
  it("shows a skeleton, then the bot with its status and tabs", async () => {
    vi.mocked(getBotAction).mockResolvedValue(ok(makeBot({ status: "PUBLISHED" })) as never);
    renderWithProviders(<BotDetailView botId={BOT_ID} />);
    expect(screen.getByTestId("bot-skeleton")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Support assistant" })).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();
    for (const name of ["Knowledge", "Behavior", "Appearance", "Publish", "Playground", "Conversations"]) {
      expect(screen.getByRole("tab", { name: new RegExp(name) })).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: /Back to Studio/ })).toHaveAttribute("href", "/studio");
  });

  it("shows a not-found state without a retry button", async () => {
    vi.mocked(getBotAction).mockResolvedValue(err("BOT_NOT_FOUND") as never);
    renderWithProviders(<BotDetailView botId={BOT_ID} />);
    expect(await screen.findByText("Bot not found")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
  });

  it("shows an error state with retry for other failures", async () => {
    vi.mocked(getBotAction).mockResolvedValueOnce(err("BACKEND_UNAVAILABLE") as never);
    vi.mocked(getBotAction).mockResolvedValue(ok(makeBot()) as never);
    renderWithProviders(<BotDetailView botId={BOT_ID} />);
    expect(await screen.findByText("Could not load the bot")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByRole("heading", { name: "Support assistant" })).toBeInTheDocument();
  });

  it("tracks unsaved changes across tabs and discards them", async () => {
    vi.mocked(getBotAction).mockResolvedValue(ok(makeBot()) as never);
    const name = await openBehavior();
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    await userEvent.type(name, " v2");
    expect(await screen.findByText("Unsaved changes")).toBeInTheDocument();

    // The draft survives a tab switch.
    await userEvent.click(screen.getByRole("tab", { name: /Appearance/ }));
    await userEvent.click(screen.getByRole("tab", { name: /Behavior/ }));
    expect(await screen.findByLabelText("Name")).toHaveValue("Support assistant v2");

    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Support assistant");
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
  });

  it("saves the whole form and clears the unsaved state", async () => {
    vi.mocked(getBotAction).mockResolvedValue(ok(makeBot()) as never);
    vi.mocked(updateBotAction).mockImplementation(async (_id, form) => ok(makeBot({ ...(form as object) })) as never);
    const name = await openBehavior();
    await userEvent.clear(name);
    await userEvent.type(name, "Help desk");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(updateBotAction).toHaveBeenCalledWith(BOT_ID, expect.objectContaining({ name: "Help desk", top_k: 4, system_prompt: null })),
    );
    await waitFor(() => expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Bot saved");
  });

  it("validates locally and shows field-level errors without calling the backend", async () => {
    vi.mocked(getBotAction).mockResolvedValue(ok(makeBot()) as never);
    const name = await openBehavior();
    await userEvent.clear(name);
    await userEvent.click(await screen.findByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Enter a name.")).toBeInTheDocument();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(updateBotAction).not.toHaveBeenCalled();
  });

  it("shows field errors returned by the backend", async () => {
    vi.mocked(getBotAction).mockResolvedValue(ok(makeBot()) as never);
    vi.mocked(updateBotAction).mockResolvedValue(
      err("VALIDATION_ERROR", "The request is invalid.", [{ field: "welcome_message", message: "Welcome message contains blocked text." }]) as never,
    );
    const name = await openBehavior();
    await userEvent.type(name, "!");
    await userEvent.click(await screen.findByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Welcome message contains blocked text.")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalled();
  });

  it("switches between the default prompt and a custom prompt", async () => {
    vi.mocked(getBotAction).mockResolvedValue(ok(makeBot()) as never);
    vi.mocked(updateBotAction).mockResolvedValue(ok(makeBot({ system_prompt: "Be brief." })) as never);
    await openBehavior();
    expect(screen.queryByLabelText("Custom prompt")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("switch", { name: /Use the default bot prompt/ }));
    await userEvent.type(await screen.findByLabelText("Custom prompt"), "Be brief.");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(updateBotAction).toHaveBeenCalledWith(BOT_ID, expect.objectContaining({ system_prompt: "Be brief." })));
  });

  it("rejects an empty custom prompt", async () => {
    vi.mocked(getBotAction).mockResolvedValue(ok(makeBot()) as never);
    await openBehavior();
    await userEvent.click(screen.getByRole("switch", { name: /Use the default bot prompt/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Save changes" }));
    expect(await screen.findByText(/The prompt cannot be empty/)).toBeInTheDocument();
    expect(updateBotAction).not.toHaveBeenCalled();
  });

  it("limits suggested questions to four and lets you remove one", async () => {
    vi.mocked(getBotAction).mockResolvedValue(ok(makeBot({ suggested_questions: ["a", "b", "c"] })) as never);
    await openBehavior();
    const add = screen.getByRole("button", { name: "Add question" });
    await userEvent.click(add);
    expect(screen.getAllByRole("textbox", { name: /^Suggested question/ })).toHaveLength(4);
    expect(add).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Remove question 4" }));
    expect(add).toBeEnabled();
    expect(screen.getAllByRole("textbox", { name: /^Suggested question/ })).toHaveLength(3);
  });

  it("offers the installed models once the global model is turned off", async () => {
    vi.mocked(getBotAction).mockResolvedValue(ok(makeBot()) as never);
    await openBehavior();
    expect(await screen.findByText(/Currently qwen3:8b/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("switch", { name: /Use the global chat model/ }));
    const trigger = await screen.findByRole("combobox", { name: "Chat model" });
    expect(within(trigger).getByText("qwen3:8b")).toBeInTheDocument();
  });

  it("falls back to a text field when installed models cannot be listed", async () => {
    vi.mocked(getBotAction).mockResolvedValue(ok(makeBot({ chat_model: "custom:1b" })) as never);
    vi.mocked(getModelsAction).mockResolvedValue(err("OLLAMA_UNAVAILABLE") as never);
    await openBehavior();
    expect(await screen.findByRole("textbox", { name: "Chat model" })).toHaveValue("custom:1b");
  });
});