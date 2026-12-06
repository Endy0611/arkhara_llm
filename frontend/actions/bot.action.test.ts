import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/bot.service", () => ({
  listBots: vi.fn(),
  createBot: vi.fn(),
  getBot: vi.fn(),
  updateBot: vi.fn(),
  setBotDocuments: vi.fn(),
  setBotOrigins: vi.fn(),
  setBotStatus: vi.fn(),
  createBotKey: vi.fn(),
  revokeBotKey: vi.fn(),
  deleteBot: vi.fn(),
  getBotEmbed: vi.fn(),
  getBotStats: vi.fn(),
  listBotConversations: vi.fn(),
  getBotConversationMessages: vi.fn(),
}));

import * as actions from "@/actions/bot.action";
import { botToForm } from "@/lib/bot-utils";
import { ApiError } from "@/lib/api";
import * as service from "@/services/bot.service";
import { BOT_ID, DOC_A, KEY_ID, makeBot } from "@/test/bot";

const VALID = botToForm(makeBot());
const fieldOf = (result: { error: { details: unknown } | null }) => (result.error?.details as { field: string }[])[0].field;

beforeEach(() => vi.clearAllMocks());

describe("bot actions: ids", () => {
  it.each([
    ["getBotAction", () => actions.getBotAction("nope")],
    ["updateBotAction", () => actions.updateBotAction("nope", VALID)],
    ["setBotDocumentsAction", () => actions.setBotDocumentsAction("nope", [])],
    ["setBotOriginsAction", () => actions.setBotOriginsAction("nope", [])],
    ["setBotStatusAction", () => actions.setBotStatusAction("nope", "DRAFT")],
    ["createBotKeyAction", () => actions.createBotKeyAction("nope")],
    ["revokeBotKeyAction", () => actions.revokeBotKeyAction("nope", KEY_ID)],
    ["deleteBotAction", () => actions.deleteBotAction("nope")],
    ["getBotEmbedAction", () => actions.getBotEmbedAction("nope")],
    ["getBotStatsAction", () => actions.getBotStatsAction("nope", 7)],
    ["listBotConversationsAction", () => actions.listBotConversationsAction("nope")],
    ["getBotConversationMessagesAction", () => actions.getBotConversationMessagesAction("nope", KEY_ID)],
  ])("%s rejects a bad bot id without calling the backend", async (_name, call) => {
    const result = await call();
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe("BOT_NOT_FOUND");
    for (const fn of Object.values(service)) expect(fn).not.toHaveBeenCalled();
  });

  it("rejects bad key and conversation ids", async () => {
    expect((await actions.revokeBotKeyAction(BOT_ID, "x")).error?.code).toBe("NOT_FOUND");
    expect((await actions.getBotConversationMessagesAction(BOT_ID, "x")).error?.code).toBe("CONVERSATION_NOT_FOUND");
    expect(service.revokeBotKey).not.toHaveBeenCalled();
  });
});

describe("bot actions: validation", () => {
  it("rejects an empty or over-long name and description on create", async () => {
    expect(fieldOf(await actions.createBotAction({ name: "   " }))).toBe("name");
    expect(fieldOf(await actions.createBotAction({ name: "x".repeat(81) }))).toBe("name");
    expect(fieldOf(await actions.createBotAction({ name: "ok", description: "x".repeat(501) }))).toBe("description");
    expect(service.createBot).not.toHaveBeenCalled();
  });

  it("creates a bot with a trimmed name", async () => {
    vi.mocked(service.createBot).mockResolvedValue(makeBot());
    const result = await actions.createBotAction({ name: "  Help desk  " });
    expect(result.success).toBe(true);
    expect(service.createBot).toHaveBeenCalledWith(expect.objectContaining({ name: "Help desk" }));
  });

  it.each([
    ["name", { name: "x".repeat(81) }, "name"],
    ["description", { description: "x".repeat(501) }, "description"],
    ["welcome", { welcome_message: "x".repeat(301) }, "welcome_message"],
    ["temperature", { temperature: 2.1 }, "temperature"],
    ["top_k low", { top_k: 0 }, "top_k"],
    ["top_k high", { top_k: 11 }, "top_k"],
    ["language", { language: "fr" }, "language"],
    ["too many questions", { suggested_questions: ["a", "b", "c", "d", "e"] }, "suggested_questions"],
    ["long question", { suggested_questions: ["x".repeat(121)] }, "suggested_questions.0"],
    ["empty custom prompt", { system_prompt: "   " }, "system_prompt"],
  ])("rejects an invalid %s on update", async (_name, patch, field) => {
    const result = await actions.updateBotAction(BOT_ID, { ...VALID, ...patch });
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe("VALIDATION_ERROR");
    expect(fieldOf(result)).toBe(field);
    expect(service.updateBot).not.toHaveBeenCalled();
  });

  it.each([
    ["colour name", { primary_color: "blue" }, "theme.primary_color"],
    ["short hex", { primary_color: "#fff" }, "theme.primary_color"],
    ["hex without #", { primary_color: "2563eb" }, "theme.primary_color"],
    ["position", { position: "top-left" }, "theme.position"],
    ["empty title", { title: "  " }, "theme.title"],
    ["long title", { title: "x".repeat(41) }, "theme.title"],
    ["long launcher label", { launcher_label: "x".repeat(31) }, "theme.launcher_label"],
  ])("rejects an invalid theme %s", async (_name, theme, field) => {
    const result = await actions.updateBotAction(BOT_ID, { ...VALID, theme: { ...VALID.theme, ...theme } });
    expect(result.success).toBe(false);
    expect(fieldOf(result)).toBe(field);
    expect(service.updateBot).not.toHaveBeenCalled();
  });

  it("rejects unknown fields", async () => {
    expect((await actions.updateBotAction(BOT_ID, { ...VALID, status: "PUBLISHED" })).success).toBe(false);
  });

  it("cleans blank questions and a blank launcher label before forwarding", async () => {
    vi.mocked(service.updateBot).mockResolvedValue(makeBot());
    const result = await actions.updateBotAction(BOT_ID, {
      ...VALID,
      suggested_questions: ["  Hours?  ", "   "],
      theme: { ...VALID.theme, primary_color: "#FF8800", launcher_label: "  " },
    });
    expect(result.success).toBe(true);
    expect(service.updateBot).toHaveBeenCalledWith(
      BOT_ID,
      expect.objectContaining({
        suggested_questions: ["Hours?"],
        theme: expect.objectContaining({ primary_color: "#FF8800", launcher_label: null }),
      }),
    );
  });

  it("limits documents to 100 valid ids", async () => {
    expect((await actions.setBotDocumentsAction(BOT_ID, ["x"])).success).toBe(false);
    const tooMany = Array.from({ length: 101 }, () => DOC_A);
    expect((await actions.setBotDocumentsAction(BOT_ID, tooMany)).success).toBe(false);
    expect(service.setBotDocuments).not.toHaveBeenCalled();
    vi.mocked(service.setBotDocuments).mockResolvedValue(makeBot());
    expect((await actions.setBotDocumentsAction(BOT_ID, [DOC_A])).success).toBe(true);
    expect(service.setBotDocuments).toHaveBeenCalledWith(BOT_ID, [DOC_A]);
  });

  it("limits origins to 20 non-empty entries and leaves the format to the backend", async () => {
    expect((await actions.setBotOriginsAction(BOT_ID, Array.from({ length: 21 }, (_, i) => `https://a${i}.com`))).success).toBe(false);
    expect((await actions.setBotOriginsAction(BOT_ID, [""])).success).toBe(false);
    vi.mocked(service.setBotOrigins).mockResolvedValue(makeBot());
    expect((await actions.setBotOriginsAction(BOT_ID, ["https://example.com"])).success).toBe(true);
  });

  it("only accepts the three statuses", async () => {
    expect((await actions.setBotStatusAction(BOT_ID, "ARCHIVED")).success).toBe(false);
    vi.mocked(service.setBotStatus).mockResolvedValue(makeBot({ status: "DISABLED" }));
    expect((await actions.setBotStatusAction(BOT_ID, "DISABLED")).success).toBe(true);
    expect(service.setBotStatus).toHaveBeenCalledWith(BOT_ID, "DISABLED");
  });

  it("clamps stats days and paging", async () => {
    vi.mocked(service.getBotStats).mockResolvedValue({ days: 90, conversations: 0, messages: 0, unanswered: 0, daily: [] });
    await actions.getBotStatsAction(BOT_ID, 1000);
    expect(service.getBotStats).toHaveBeenCalledWith(BOT_ID, 90);
    vi.mocked(service.listBotConversations).mockResolvedValue({ items: [], total: 0, page: 1, size: 100 });
    await actions.listBotConversationsAction(BOT_ID, -5, 5000);
    expect(service.listBotConversations).toHaveBeenCalledWith(BOT_ID, 1, 100);
  });
});

describe("bot actions: results", () => {
  it("returns success results and null for deletes", async () => {
    vi.mocked(service.deleteBot).mockResolvedValue(undefined);
    expect(await actions.deleteBotAction(BOT_ID)).toEqual({ success: true, data: null, error: null });
  });

  it("maps the new error codes to readable messages and keeps details", async () => {
    vi.mocked(service.setBotStatus).mockRejectedValue(new ApiError("BOT_NOT_READY", "", 422, { missing: ["keys"] }));
    const result = await actions.setBotStatusAction(BOT_ID, "PUBLISHED");
    expect(result.error).toEqual({
      code: "BOT_NOT_READY",
      message: "This bot is not ready to publish yet. Finish the items in the checklist.",
      details: { missing: ["keys"] },
    });
    vi.mocked(service.getBot).mockRejectedValue(new ApiError("BOT_NOT_FOUND", "", 404));
    expect((await actions.getBotAction(BOT_ID)).error?.message).toContain("Bot not found");
  });

  it.each(["INVALID_ORIGIN", "RATE_LIMITED", "BOT_BUSY", "INVALID_BOT_KEY", "BOT_UNAVAILABLE"])("has a message for %s", async (code) => {
    vi.mocked(service.getBot).mockRejectedValue(new ApiError(code, "", 400));
    const message = (await actions.getBotAction(BOT_ID)).error?.message;
    expect(message).toBeTruthy();
    expect(message).not.toBe("Something went wrong. Please try again.");
  });

  it("never throws on a network failure", async () => {
    vi.mocked(service.listBots).mockRejectedValue(new Error("boom"));
    expect((await actions.listBotsAction()).error?.code).toBe("INTERNAL_ERROR");
  });
});