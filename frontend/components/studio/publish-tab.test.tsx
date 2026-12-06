import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("@/actions/bot.action", () => ({
  getBotEmbedAction: vi.fn(),
  setBotStatusAction: vi.fn(),
  setBotOriginsAction: vi.fn(),
  createBotKeyAction: vi.fn(),
  revokeBotKeyAction: vi.fn(),
}));

import {
  createBotKeyAction,
  getBotEmbedAction,
  revokeBotKeyAction,
  setBotOriginsAction,
  setBotStatusAction,
} from "@/actions/bot.action";
import { PublishTab } from "@/components/studio/publish-tab";
import { BOT_ID, DOC_A, KEY_ID, err, makeBot, ok } from "@/test/bot";
import { renderWithProviders } from "@/test/utils";
import type { Bot, CreatedKey } from "@/types/bot";

const FULL_KEY = "pk_live_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefg";
const CREATED: CreatedKey = { id: KEY_ID, key: FULL_KEY, prefix: FULL_KEY.slice(0, 12), created_at: "2026-12-06T10:00:00Z" };
const TEMPLATE = `<script src="https://bots.example.com/public/v1/widget.js" data-bot="${BOT_ID}" data-key="YOUR_BOT_KEY" async></script>`;
const EMBED = { public_base_url: "https://bots.example.com", widget_url: "https://bots.example.com/public/v1/widget.js", snippet_template: TEMPLATE };
const ACTIVE_KEY = { id: KEY_ID, prefix: "pk_live_AbCd", created_at: "2026-12-06T10:00:00Z", last_used_at: null, revoked_at: null };

/** Holds the one-time key the way BotDetailView does: in component state. */
function Harness({ bot, initialKey = null }: { bot: Bot; initialKey?: CreatedKey | null }) {
  const [freshKey, setFreshKey] = useState<CreatedKey | null>(initialKey);
  return <PublishTab bot={bot} freshKey={freshKey} onFreshKey={setFreshKey} />;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getBotEmbedAction).mockResolvedValue(ok(EMBED) as never);
});

describe("PublishTab: embed snippet", () => {
  it("keeps the YOUR_BOT_KEY placeholder until a key is created", async () => {
    renderWithProviders(<Harness bot={makeBot({ keys: [ACTIVE_KEY] })} />);
    const snippet = await screen.findByTestId("embed-snippet");
    expect(snippet).toHaveTextContent('data-key="YOUR_BOT_KEY"');
    expect(screen.getByText(/still contains YOUR_BOT_KEY/)).toBeInTheDocument();
  });

  it("swaps in the key that was just created", async () => {
    renderWithProviders(<Harness bot={makeBot()} initialKey={CREATED} />);
    const snippet = await screen.findByTestId("embed-snippet");
    expect(snippet).toHaveTextContent(`data-key="${FULL_KEY}"`);
    expect(snippet).not.toHaveTextContent("YOUR_BOT_KEY");
    expect(screen.getByRole("button", { name: "Copy snippet" })).toBeInTheDocument();
  });

  it("tells the admin to set PUBLIC_BASE_URL when the server has no address", async () => {
    vi.mocked(getBotEmbedAction).mockResolvedValue(ok({ public_base_url: null, widget_url: null, snippet_template: null }) as never);
    renderWithProviders(<Harness bot={makeBot()} />);
    expect(await screen.findByText("Set PUBLIC_BASE_URL on the server (see docs/deployment.md).")).toBeInTheDocument();
    expect(screen.queryByTestId("embed-snippet")).not.toBeInTheDocument();
    expect(screen.getByTestId("check-server")).toHaveAttribute("data-state", "missing");
  });

  it("explains how to test", async () => {
    renderWithProviders(<Harness bot={makeBot()} />);
    expect(await screen.findByText("How to test")).toBeInTheDocument();
    expect(screen.getByText(/a file opened from disk sends no website address/)).toBeInTheDocument();
  });
});

describe("PublishTab: keys", () => {
  it("shows the full key once in a dialog with a warning and copy, then fills the snippet", async () => {
    vi.mocked(createBotKeyAction).mockResolvedValue(ok(CREATED) as never);
    renderWithProviders(<Harness bot={makeBot()} />);
    await screen.findByTestId("embed-snippet");

    await userEvent.click(screen.getByRole("button", { name: "Create key" }));
    const dialog = await screen.findByRole("dialog", { name: "Your new key" });
    expect(within(dialog).getByTestId("new-key")).toHaveTextContent(FULL_KEY);
    expect(within(dialog).getByRole("alert")).toHaveTextContent(/shown only once/);
    expect(within(dialog).getByRole("button", { name: "Copy key" })).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: "I have copied it" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // The dialog is gone, the key is not shown anywhere except inside the snippet.
    expect(screen.queryByTestId("new-key")).not.toBeInTheDocument();
    expect(screen.getByTestId("embed-snippet")).toHaveTextContent(FULL_KEY);
  });

  it("lists keys by prefix and revokes one after confirming", async () => {
    vi.mocked(revokeBotKeyAction).mockResolvedValue(ok(null) as never);
    const bot = makeBot({
      keys: [ACTIVE_KEY, { ...ACTIVE_KEY, id: "old", prefix: "pk_live_ZZZZ", last_used_at: "2026-12-05T10:00:00Z", revoked_at: "2026-12-05T11:00:00Z" }],
    });
    renderWithProviders(<Harness bot={bot} />);
    expect(await screen.findByText("pk_live_AbCd…")).toBeInTheDocument();
    expect(screen.getByText("Never")).toBeInTheDocument();
    expect(screen.getByText("Revoked")).toBeInTheDocument();
    // Only the active key can be revoked.
    expect(screen.getAllByRole("button", { name: /^Revoke key/ })).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "Revoke key pk_live_AbCd" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(revokeBotKeyAction).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(revokeBotKeyAction).toHaveBeenCalledWith(BOT_ID, KEY_ID));
  });

  it("blocks a sixth active key", async () => {
    const keys = Array.from({ length: 5 }, (_, i) => ({ ...ACTIVE_KEY, id: `k${i}`, prefix: `pk_live_k${i}xx` }));
    renderWithProviders(<Harness bot={makeBot({ keys })} />);
    expect(await screen.findByRole("button", { name: "Create key" })).toBeDisabled();
    expect(screen.getByText(/at most 5 active keys/)).toBeInTheDocument();
  });
});

describe("PublishTab: publish, checklist and kill switch", () => {
  it("builds the checklist from local state", async () => {
    renderWithProviders(<Harness bot={makeBot({ document_ids: [DOC_A], keys: [ACTIVE_KEY], allowed_origins: [] })} />);
    await screen.findByTestId("embed-snippet");
    expect(screen.getByTestId("check-documents")).toHaveAttribute("data-state", "done");
    expect(screen.getByTestId("check-keys")).toHaveAttribute("data-state", "done");
    expect(screen.getByTestId("check-origins")).toHaveAttribute("data-state", "missing");
    expect(screen.getByTestId("check-server")).toHaveAttribute("data-state", "done");
  });

  it("marks what the server says is missing after BOT_NOT_READY", async () => {
    vi.mocked(setBotStatusAction).mockResolvedValue(err("BOT_NOT_READY", "", { missing: ["documents", "keys"] }) as never);
    // Locally everything looks fine; the server disagrees about the documents (for example none are Ready).
    const bot = makeBot({ document_ids: [DOC_A], keys: [ACTIVE_KEY], allowed_origins: ["https://example.com"] });
    renderWithProviders(<Harness bot={bot} />);
    await screen.findByTestId("embed-snippet");
    expect(screen.getByTestId("check-documents")).toHaveAttribute("data-state", "done");

    await userEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(setBotStatusAction).toHaveBeenCalledWith(BOT_ID, "PUBLISHED"));
    await waitFor(() => expect(screen.getByTestId("check-documents")).toHaveAttribute("data-state", "missing"));
    expect(screen.getByTestId("check-keys")).toHaveAttribute("data-state", "missing");
    expect(screen.getByTestId("check-origins")).toHaveAttribute("data-state", "done");
    expect(within(screen.getByTestId("check-documents")).getByText(/The server reports this as missing/)).toBeInTheDocument();
  });

  it("publishes and caches the returned bot", async () => {
    const published = makeBot({ status: "PUBLISHED" });
    vi.mocked(setBotStatusAction).mockResolvedValue(ok(published) as never);
    const { client } = renderWithProviders(<Harness bot={makeBot()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Publish" }));
    await waitFor(() => expect(client.getQueryData(["bots", "detail", BOT_ID])).toEqual(published));
  });

  it("disables a published bot only after confirming (kill switch)", async () => {
    vi.mocked(setBotStatusAction).mockResolvedValue(ok(makeBot({ status: "DISABLED" })) as never);
    renderWithProviders(<Harness bot={makeBot({ status: "PUBLISHED" })} />);
    await userEvent.click(await screen.findByRole("button", { name: "Disable bot" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByText(/kill switch/)).toBeInTheDocument();
    expect(setBotStatusAction).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole("button", { name: "Disable bot" }));
    await waitFor(() => expect(setBotStatusAction).toHaveBeenCalledWith(BOT_ID, "DISABLED"));
  });

  it("offers Publish again and Back to draft for a disabled bot", async () => {
    vi.mocked(setBotStatusAction).mockResolvedValue(ok(makeBot()) as never);
    renderWithProviders(<Harness bot={makeBot({ status: "DISABLED" })} />);
    expect(await screen.findByRole("button", { name: "Publish again" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back to draft" }));
    await waitFor(() => expect(setBotStatusAction).toHaveBeenCalledWith(BOT_ID, "DRAFT"));
  });
});

describe("PublishTab: allowed websites", () => {
  it("normalises an address before adding it and saves the list", async () => {
    vi.mocked(setBotOriginsAction).mockResolvedValue(ok(makeBot({ allowed_origins: ["https://example.com"] })) as never);
    renderWithProviders(<Harness bot={makeBot()} />);
    const input = await screen.findByLabelText("Website address");
    await userEvent.type(input, "HTTPS://Example.com/{enter}");
    expect(screen.getByText("https://example.com")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save websites" }));
    await waitFor(() => expect(setBotOriginsAction).toHaveBeenCalledWith(BOT_ID, ["https://example.com"]));
  });

  it.each([
    ["example.com", /Start with http:\/\/ or https:\/\//],
    ["https://example.com/app", /without a path/],
    ["https://*.example.com", /Wildcards are not allowed/],
  ])("explains why %s is not accepted", async (value, message) => {
    renderWithProviders(<Harness bot={makeBot()} />);
    await userEvent.type(await screen.findByLabelText("Website address"), `${value}{enter}`);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save websites" })).toBeDisabled();
  });

  it("allows localhost and rejects duplicates", async () => {
    renderWithProviders(<Harness bot={makeBot({ allowed_origins: ["http://localhost:3000"] })} />);
    await userEvent.type(await screen.findByLabelText("Website address"), "http://localhost:3000{enter}");
    expect(await screen.findByText("That website is already in the list.")).toBeInTheDocument();
  });

  it("shows the backend INVALID_ORIGIN message with the offending value", async () => {
    vi.mocked(setBotOriginsAction).mockResolvedValue(err("INVALID_ORIGIN", "Origin is not allowed here.", { origin: "https://bad.test" }) as never);
    renderWithProviders(<Harness bot={makeBot()} />);
    await userEvent.type(await screen.findByLabelText("Website address"), "https://bad.test{enter}");
    await userEvent.click(screen.getByRole("button", { name: "Save websites" }));
    expect(await screen.findByText(/Not saved: https:\/\/bad\.test was rejected\. Origin is not allowed here\./)).toBeInTheDocument();
  });

  it("removes a website from the draft list", async () => {
    renderWithProviders(<Harness bot={makeBot({ allowed_origins: ["https://a.com", "https://b.com"] })} />);
    await userEvent.click(await screen.findByRole("button", { name: "Remove https://a.com" }));
    expect(screen.queryByText("https://a.com")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save websites" })).toBeEnabled();
  });
});