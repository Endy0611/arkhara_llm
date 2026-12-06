"use server";

import { fail, invalid, run } from "@/lib/action-result";
import {
  botFormSchema,
  botStatusSchema,
  createBotSchema,
  documentIdsSchema,
  originsSchema,
} from "@/lib/bot-validation";
import { cleanBotForm } from "@/lib/bot-utils";
import { uuidSchema, zodFieldErrors } from "@/lib/validation";
import * as botService from "@/services/bot.service";
import type { ActionResult } from "@/types/action";
import type {
  Bot,
  BotConversationList,
  BotConversationMessage,
  BotList,
  BotStats,
  CreatedKey,
  EmbedInfo,
} from "@/types/bot";

function checkId(id: unknown): string | null {
  const parsed = uuidSchema.safeParse(id);
  return parsed.success ? parsed.data : null;
}

export async function listBotsAction(): Promise<ActionResult<BotList>> {
  return run(() => botService.listBots());
}

export async function createBotAction(input: unknown): Promise<ActionResult<Bot>> {
  const parsed = createBotSchema.safeParse(input);
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  return run(() => botService.createBot(parsed.data));
}

export async function getBotAction(id: string): Promise<ActionResult<Bot>> {
  const valid = checkId(id);
  if (!valid) return fail("BOT_NOT_FOUND");
  return run(() => botService.getBot(valid));
}

export async function updateBotAction(id: string, input: unknown): Promise<ActionResult<Bot>> {
  const valid = checkId(id);
  if (!valid) return fail("BOT_NOT_FOUND");
  // Blank suggested questions and a blank launcher label are cleaned up, not rejected.
  const candidate = input && typeof input === "object" ? cleanBotForm(input as Parameters<typeof cleanBotForm>[0]) : input;
  const parsed = botFormSchema.safeParse(candidate);
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  return run(() => botService.updateBot(valid, parsed.data));
}

export async function setBotDocumentsAction(id: string, documentIds: unknown): Promise<ActionResult<Bot>> {
  const valid = checkId(id);
  if (!valid) return fail("BOT_NOT_FOUND");
  const parsed = documentIdsSchema.safeParse({ document_ids: documentIds });
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  return run(() => botService.setBotDocuments(valid, parsed.data.document_ids));
}

export async function setBotOriginsAction(id: string, origins: unknown): Promise<ActionResult<Bot>> {
  const valid = checkId(id);
  if (!valid) return fail("BOT_NOT_FOUND");
  const parsed = originsSchema.safeParse({ origins });
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  return run(() => botService.setBotOrigins(valid, parsed.data.origins));
}

export async function setBotStatusAction(id: string, status: unknown): Promise<ActionResult<Bot>> {
  const valid = checkId(id);
  if (!valid) return fail("BOT_NOT_FOUND");
  const parsed = botStatusSchema.safeParse({ status });
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  return run(() => botService.setBotStatus(valid, parsed.data.status));
}

export async function createBotKeyAction(id: string): Promise<ActionResult<CreatedKey>> {
  const valid = checkId(id);
  if (!valid) return fail("BOT_NOT_FOUND");
  return run(() => botService.createBotKey(valid));
}

export async function revokeBotKeyAction(id: string, keyId: string): Promise<ActionResult<null>> {
  const valid = checkId(id);
  if (!valid) return fail("BOT_NOT_FOUND");
  const validKey = checkId(keyId);
  if (!validKey) return fail("NOT_FOUND");
  return run(async () => {
    await botService.revokeBotKey(valid, validKey);
    return null;
  });
}

export async function deleteBotAction(id: string): Promise<ActionResult<null>> {
  const valid = checkId(id);
  if (!valid) return fail("BOT_NOT_FOUND");
  return run(async () => {
    await botService.deleteBot(valid);
    return null;
  });
}

export async function getBotEmbedAction(id: string): Promise<ActionResult<EmbedInfo>> {
  const valid = checkId(id);
  if (!valid) return fail("BOT_NOT_FOUND");
  return run(() => botService.getBotEmbed(valid));
}

export async function getBotStatsAction(id: string, days = 7): Promise<ActionResult<BotStats>> {
  const valid = checkId(id);
  if (!valid) return fail("BOT_NOT_FOUND");
  const safeDays = Math.min(90, Math.max(1, Math.floor(Number(days) || 7)));
  return run(() => botService.getBotStats(valid, safeDays));
}

export async function listBotConversationsAction(id: string, page = 1, size = 20): Promise<ActionResult<BotConversationList>> {
  const valid = checkId(id);
  if (!valid) return fail("BOT_NOT_FOUND");
  const safePage = Math.max(1, Math.floor(Number(page) || 1));
  const safeSize = Math.min(100, Math.max(1, Math.floor(Number(size) || 20)));
  return run(() => botService.listBotConversations(valid, safePage, safeSize));
}

export async function getBotConversationMessagesAction(
  id: string,
  conversationId: string,
): Promise<ActionResult<BotConversationMessage[]>> {
  const valid = checkId(id);
  if (!valid) return fail("BOT_NOT_FOUND");
  const validConversation = checkId(conversationId);
  if (!validConversation) return fail("CONVERSATION_NOT_FOUND");
  return run(() => botService.getBotConversationMessages(valid, validConversation));
}