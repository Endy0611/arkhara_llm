import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("@/actions/bot.action", () => ({
  listBotsAction: vi.fn(),
  createBotAction: vi.fn(),
  deleteBotAction: vi.fn(),
}));

import { createBotAction, deleteBotAction, listBotsAction } from "@/actions/bot.action";
import { StudioView } from "@/components/studio/studio-view";
import { BOT_ID, err, makeBot, ok } from "@/test/bot";
import { renderWithProviders } from "@/test/utils";

const SUMMARIES = [
  { id: BOT_ID, name: "Support assistant", slug: "support", status: "PUBLISHED", document_count: 3, conversation_count: 12, updated_at: "2026-12-05T10:00:00Z" },
  { id: "b2", name: "HR helper", slug: "hr", status: "DRAFT", document_count: 0, conversation_count: 0, updated_at: "2026-12-04T10:00:00Z" },
  { id: "b3", name: "Old bot", slug: "old", status: "DISABLED", document_count: 1, conversation_count: 4, updated_at: "2026-12-03T10:00:00Z" },
];

beforeEach(() => vi.clearAllMocks());

describe("StudioView", () => {
  it("shows a skeleton, then a card per bot with status, documents and conversations", async () => {
    vi.mocked(listBotsAction).mockResolvedValue(ok({ items: SUMMARIES, total: 3 }) as never);
    renderWithProviders(<StudioView />);
    expect(screen.getByTestId("bots-skeleton")).toBeInTheDocument();

    const link = await screen.findByRole("link", { name: "Support assistant" });
    expect(link).toHaveAttribute("href", `/studio/${BOT_ID}`);
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByText("Disabled")).toBeInTheDocument();
    expect(screen.getByText("Documents: 3")).toBeInTheDocument();
    expect(screen.getByText("Conversations: 12")).toBeInTheDocument();
  });

  it("explains what a bot is when there are none", async () => {
    vi.mocked(listBotsAction).mockResolvedValue(ok({ items: [], total: 0 }) as never);
    renderWithProviders(<StudioView />);
    expect(await screen.findByText("No bots yet")).toBeInTheDocument();
    expect(screen.getByText(/A bot is a chatbot built from the documents you choose/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "New bot" }).length).toBeGreaterThanOrEqual(2);
  });

  it("shows an error state with retry", async () => {
    vi.mocked(listBotsAction).mockResolvedValueOnce(err("BACKEND_UNAVAILABLE") as never);
    vi.mocked(listBotsAction).mockResolvedValue(ok({ items: SUMMARIES, total: 3 }) as never);
    renderWithProviders(<StudioView />);
    expect(await screen.findByText("Could not load your bots")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByRole("link", { name: "HR helper" })).toBeInTheDocument();
  });

  it("creates a bot from the dialog and opens it", async () => {
    vi.mocked(listBotsAction).mockResolvedValue(ok({ items: [], total: 0 }) as never);
    vi.mocked(createBotAction).mockResolvedValue(ok(makeBot()) as never);
    renderWithProviders(<StudioView />);
    await userEvent.click((await screen.findAllByRole("button", { name: "New bot" }))[0]);

    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Name"), "Support assistant");
    await userEvent.type(within(dialog).getByLabelText(/Description/), "Handbook answers");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create bot" }));

    await waitFor(() =>
      expect(createBotAction).toHaveBeenCalledWith({ name: "Support assistant", description: "Handbook answers" }),
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/studio/${BOT_ID}`));
  });

  it("does not call the backend for an empty name", async () => {
    vi.mocked(listBotsAction).mockResolvedValue(ok({ items: [], total: 0 }) as never);
    renderWithProviders(<StudioView />);
    await userEvent.click((await screen.findAllByRole("button", { name: "New bot" }))[0]);
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create bot" }));
    expect(await within(dialog).findByText("Enter a name.")).toBeInTheDocument();
    expect(createBotAction).not.toHaveBeenCalled();
  });

  it("deletes a bot only after confirming", async () => {
    vi.mocked(listBotsAction).mockResolvedValue(ok({ items: SUMMARIES, total: 3 }) as never);
    vi.mocked(deleteBotAction).mockResolvedValue(ok(null) as never);
    renderWithProviders(<StudioView />);
    await userEvent.click(await screen.findByRole("button", { name: "Actions for HR helper" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Delete bot/ }));

    const confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByText(/"HR helper" will be removed with its keys/)).toBeInTheDocument();
    expect(deleteBotAction).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole("button", { name: "Delete bot" }));
    await waitFor(() => expect(deleteBotAction).toHaveBeenCalledWith("b2"));
  });
});