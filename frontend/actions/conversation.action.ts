"use server";

import { fail, invalid, run } from "@/lib/action-result";
import { titleSchema, uuidSchema, zodFieldErrors } from "@/lib/validation";
import * as conversationService from "@/services/conversation.service";
import type { ActionResult } from "@/types/action";
import type { ChatMessage, Conversation, ConversationExport, ConversationList } from "@/types/conversation";

function checkId(id: unknown): string | null {
  const parsed = uuidSchema.safeParse(id);
  return parsed.success ? parsed.data : null;
}

export async function listConversationsAction(page = 1, size = 20): Promise<ActionResult<ConversationList>> {
  const safePage = Math.max(1, Math.floor(page));
  const safeSize = Math.min(100, Math.max(1, Math.floor(size)));
  return run(() => conversationService.listConversations(safePage, safeSize));
}

export async function createConversationAction(): Promise<ActionResult<Conversation>> {
  return run(() => conversationService.createConversation());
}

export async function getConversationAction(id: string): Promise<ActionResult<Conversation>> {
  const valid = checkId(id);
  if (!valid) return fail("CONVERSATION_NOT_FOUND");
  return run(() => conversationService.getConversation(valid));
}

export async function renameConversationAction(id: string, title: unknown): Promise<ActionResult<Conversation>> {
  const valid = checkId(id);
  if (!valid) return fail("CONVERSATION_NOT_FOUND");
  const parsed = titleSchema.safeParse(title);
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  return run(() => conversationService.renameConversation(valid, parsed.data));
}

export async function deleteConversationAction(id: string): Promise<ActionResult<null>> {
  const valid = checkId(id);
  if (!valid) return fail("CONVERSATION_NOT_FOUND");
  return run(async () => {
    await conversationService.deleteConversation(valid);
    return null;
  });
}

export async function getMessagesAction(id: string): Promise<ActionResult<ChatMessage[]>> {
  const valid = checkId(id);
  if (!valid) return fail("CONVERSATION_NOT_FOUND");
  return run(() => conversationService.getMessages(valid));
}

export async function cancelGenerationAction(messageId: string): Promise<ActionResult<{ cancelled: boolean }>> {
  const valid = checkId(messageId);
  if (!valid) return fail("MESSAGE_NOT_FOUND");
  return run(async () => ({ cancelled: (await conversationService.cancelGeneration(valid)).cancelled }));
}

export async function exportConversationAction(id: string): Promise<ActionResult<ConversationExport>> {
  const valid = checkId(id);
  if (!valid) return fail("CONVERSATION_NOT_FOUND");
  return run(() => conversationService.exportConversation(valid));
}