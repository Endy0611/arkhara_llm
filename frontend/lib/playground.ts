import { playgroundSchema } from "@/lib/bot-validation";
import { uuidSchema, zodFieldErrors, type FieldError } from "@/lib/validation";
import type { PlaygroundBody } from "@/types/bot";

export type PlaygroundCheck =
  | { ok: true; botId: string; body: PlaygroundBody }
  | { ok: false; status: number; code: string; message: string | null; details: FieldError[] | null };

/**
 * Pure validation for the playground route handler (app/api/bots/[id]/playground/route.ts).
 * Kept here so it can be unit-tested without a server.
 */
export function checkPlaygroundRequest(botId: string, body: unknown): PlaygroundCheck {
  if (!uuidSchema.safeParse(botId).success) {
    return { ok: false, status: 404, code: "BOT_NOT_FOUND", message: null, details: null };
  }
  const parsed = playgroundSchema.safeParse(body);
  if (!parsed.success) {
    const fields = zodFieldErrors(parsed.error);
    return { ok: false, status: 422, code: "VALIDATION_ERROR", message: fields[0]?.message ?? null, details: fields };
  }
  return { ok: true, botId, body: parsed.data };
}