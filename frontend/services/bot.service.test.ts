import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiStream: vi.fn() }));

import { apiFetch, apiStream } from "@/lib/api";
import * as service from "@/services/bot.service";
import { BOT_ID, KEY_ID } from "@/test/bot";

const fetchMock = vi.mocked(apiFetch);

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockResolvedValue({});
});

describe("bot.service URL building (docs/rag-studio.md section 4)", () => {
  it("lists, creates, reads and deletes bots", async () => {
    await service.listBots();
    expect(fetchMock).toHaveBeenLastCalledWith("/bots");
    await service.createBot({ name: "Help", description: "x" });
    expect(fetchMock).toHaveBeenLastCalledWith("/bots", { method: "POST", json: { name: "Help", description: "x" } });
    await service.getBot(BOT_ID);
    expect(fetchMock).toHaveBeenLastCalledWith(`/bots/${BOT_ID}`);
    await service.deleteBot(BOT_ID);
    expect(fetchMock).toHaveBeenLastCalledWith(`/bots/${BOT_ID}`, { method: "DELETE" });
  });

  it("updates the editable fields with PUT", async () => {
    const body = { name: "A" } as never;
    await service.updateBot(BOT_ID, body);
    expect(fetchMock).toHaveBeenLastCalledWith(`/bots/${BOT_ID}`, { method: "PUT", json: body });
  });

  it("sets documents, origins and status with the documented bodies", async () => {
    await service.setBotDocuments(BOT_ID, ["d1", "d2"]);
    expect(fetchMock).toHaveBeenLastCalledWith(`/bots/${BOT_ID}/documents`, { method: "PUT", json: { document_ids: ["d1", "d2"] } });
    await service.setBotOrigins(BOT_ID, ["https://example.com"]);
    expect(fetchMock).toHaveBeenLastCalledWith(`/bots/${BOT_ID}/origins`, { method: "PUT", json: { origins: ["https://example.com"] } });
    await service.setBotStatus(BOT_ID, "PUBLISHED");
    expect(fetchMock).toHaveBeenLastCalledWith(`/bots/${BOT_ID}/status`, { method: "POST", json: { status: "PUBLISHED" } });
  });

  it("creates and revokes keys", async () => {
    await service.createBotKey(BOT_ID);
    expect(fetchMock).toHaveBeenLastCalledWith(`/bots/${BOT_ID}/keys`, { method: "POST" });
    await service.revokeBotKey(BOT_ID, KEY_ID);
    expect(fetchMock).toHaveBeenLastCalledWith(`/bots/${BOT_ID}/keys/${KEY_ID}`, { method: "DELETE" });
  });

  it("reads embed, stats and conversations", async () => {
    await service.getBotEmbed(BOT_ID);
    expect(fetchMock).toHaveBeenLastCalledWith(`/bots/${BOT_ID}/embed`);
    await service.getBotStats(BOT_ID, 30);
    expect(fetchMock).toHaveBeenLastCalledWith(`/bots/${BOT_ID}/stats?days=30`);
    await service.listBotConversations(BOT_ID, 2, 20);
    expect(fetchMock).toHaveBeenLastCalledWith(`/bots/${BOT_ID}/conversations?page=2&size=20`);
  });

  it("unwraps the items of a conversation transcript", async () => {
    fetchMock.mockResolvedValue({ items: [{ id: "m1" }] });
    expect(await service.getBotConversationMessages(BOT_ID, "c1")).toEqual([{ id: "m1" }]);
    expect(fetchMock).toHaveBeenLastCalledWith(`/bots/${BOT_ID}/conversations/c1/messages`);
  });

  it("encodes path segments", async () => {
    await service.getBot("a/b");
    expect(fetchMock).toHaveBeenLastCalledWith("/bots/a%2Fb");
  });

  it("opens the playground stream as a POST with the caller's signal", async () => {
    const signal = new AbortController().signal;
    vi.mocked(apiStream).mockResolvedValue(new Response("x"));
    await service.openPlaygroundStream(BOT_ID, { question: "Hi" }, signal);
    expect(apiStream).toHaveBeenCalledWith(`/bots/${BOT_ID}/playground/messages`, {
      method: "POST",
      json: { question: "Hi" },
      signal,
    });
  });
});