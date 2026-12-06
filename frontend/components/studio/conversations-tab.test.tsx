import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/actions/bot.action", () => ({
  getBotStatsAction: vi.fn(),
  listBotConversationsAction: vi.fn(),
  getBotConversationMessagesAction: vi.fn(),
}));

import { getBotConversationMessagesAction, getBotStatsAction, listBotConversationsAction } from "@/actions/bot.action";
import { ConversationsTab } from "@/components/studio/conversations-tab";
import { BOT_ID, err, ok } from "@/test/bot";
import { renderWithProviders } from "@/test/utils";

const STATS = {
  days: 7,
  conversations: 5,
  messages: 18,
  unanswered: 2,
  daily: [
    { date: "2026-11-30", messages: 0 },
    { date: "2026-12-01", messages: 2 },
    { date: "2026-12-02", messages: 4 },
    { date: "2026-12-03", messages: 8 },
    { date: "2026-12-04", messages: 0 },
    { date: "2026-12-05", messages: 3 },
    { date: "2026-12-06", messages: 1 },
  ],
};
const LIST = {
  items: [
    { id: "c1", visitor_label: "a1b2c3", message_count: 4, last_message_at: "2026-12-05T10:00:00Z", unanswered: true },
    { id: "c2", visitor_label: "d4e5f6", message_count: 2, last_message_at: null, unanswered: false },
  ],
  total: 2,
  page: 1,
  size: 20,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getBotStatsAction).mockResolvedValue(ok(STATS) as never);
  vi.mocked(listBotConversationsAction).mockResolvedValue(ok(LIST) as never);
});

describe("ConversationsTab", () => {
  it("shows the stats cards and a bar per day scaled to the busiest day", async () => {
    renderWithProviders(<ConversationsTab botId={BOT_ID} />);
    expect(screen.getByTestId("stats-skeleton")).toBeInTheDocument();
    expect(await screen.findByTestId("stat-conversations")).toHaveTextContent("5");
    expect(screen.getByTestId("stat-messages")).toHaveTextContent("18");
    expect(screen.getByTestId("stat-unanswered")).toHaveTextContent("2");

    const chart = screen.getByRole("img", { name: "Daily messages for the last 7 days, 18 in total" });
    const bars = within(chart).getAllByTestId("chart-bar");
    expect(bars).toHaveLength(7);
    expect(bars[3]).toHaveStyle({ height: "100%" });
    expect(bars[2]).toHaveStyle({ height: "50%" });
    expect(getBotStatsAction).toHaveBeenCalledWith(BOT_ID, 7);
  });

  it("switches to 30 days", async () => {
    renderWithProviders(<ConversationsTab botId={BOT_ID} />);
    await screen.findByTestId("stat-messages");
    await userEvent.click(screen.getByRole("button", { name: "Last 30 days" }));
    await waitFor(() => expect(getBotStatsAction).toHaveBeenCalledWith(BOT_ID, 30));
  });

  it("says so when there are no messages", async () => {
    vi.mocked(getBotStatsAction).mockResolvedValue(ok({ ...STATS, messages: 0, daily: STATS.daily.map((d) => ({ ...d, messages: 0 })) }) as never);
    renderWithProviders(<ConversationsTab botId={BOT_ID} />);
    expect(await screen.findByText("No messages in this period.")).toBeInTheDocument();
    expect(screen.queryByTestId("chart-bar")).not.toBeInTheDocument();
  });

  it("lists visitor conversations with an unanswered badge", async () => {
    renderWithProviders(<ConversationsTab botId={BOT_ID} />);
    expect(await screen.findByText("Visitor a1b2c3")).toBeInTheDocument();
    expect(screen.getByText("Visitor d4e5f6")).toBeInTheDocument();
    expect(screen.getAllByText("Unanswered").length).toBeGreaterThanOrEqual(1);
    const first = screen.getByText("Visitor a1b2c3").closest("li") as HTMLElement;
    expect(within(first).getByText("Unanswered", { selector: "[data-slot=badge]" })).toBeInTheDocument();
    const second = screen.getByText("Visitor d4e5f6").closest("li") as HTMLElement;
    expect(within(second).queryByText("Unanswered", { selector: "[data-slot=badge]" })).not.toBeInTheDocument();
  });

  it("opens a read-only transcript", async () => {
    vi.mocked(getBotConversationMessagesAction).mockResolvedValue(
      ok([
        { id: "m1", conversation_id: "c1", role: "USER", content: "Do you ship abroad?", status: "COMPLETE", sources: [] },
        { id: "m2", conversation_id: "c1", role: "ASSISTANT", content: "I could not find that in the documents.", status: "COMPLETE", sources: [] },
        {
          id: "m3",
          conversation_id: "c1",
          role: "ASSISTANT",
          content: "Returns take 14 days.",
          status: "COMPLETE",
          sources: [{ label: 1, document_name: "returns.pdf", page_number: 2 }],
        },
      ]) as never,
    );
    renderWithProviders(<ConversationsTab botId={BOT_ID} />);
    const row = (await screen.findByText("Visitor a1b2c3")).closest("li") as HTMLElement;
    await userEvent.click(within(row).getByRole("button", { name: "View transcript" }));

    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Do you ship abroad?")).toBeInTheDocument();
    expect(getBotConversationMessagesAction).toHaveBeenCalledWith(BOT_ID, "c1");
    expect(within(dialog).getByText("No sources found")).toBeInTheDocument();
    expect(within(dialog).getByText(/returns\.pdf · p\. 2/)).toBeInTheDocument();
    expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("has an empty state and error states with retry", async () => {
    vi.mocked(listBotConversationsAction).mockResolvedValue(ok({ items: [], total: 0, page: 1, size: 20 }) as never);
    vi.mocked(getBotStatsAction).mockResolvedValueOnce(err("BACKEND_UNAVAILABLE") as never);
    renderWithProviders(<ConversationsTab botId={BOT_ID} />);
    expect(await screen.findByText("No visitor conversations yet")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: /retry/i }));
    expect(await screen.findByTestId("stat-messages")).toBeInTheDocument();
  });
});