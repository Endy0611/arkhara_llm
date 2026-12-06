import { botFormSchema } from "@/lib/bot-validation";
import { zodFieldErrors, type FieldError } from "@/lib/validation";
import type { Bot, BotForm, BotKey, BotMissing } from "@/types/bot";

export const KEY_PLACEHOLDER = "YOUR_BOT_KEY";

export function botToForm(bot: Bot): BotForm {
  return {
    name: bot.name,
    description: bot.description,
    system_prompt: bot.system_prompt,
    chat_model: bot.chat_model,
    temperature: bot.temperature,
    top_k: bot.top_k,
    welcome_message: bot.welcome_message,
    suggested_questions: [...bot.suggested_questions],
    language: bot.language,
    show_sources: bot.show_sources,
    theme: { ...bot.theme },
  };
}

/** Trims text, drops blank suggested questions and turns a blank launcher label into null. */
export function cleanBotForm(form: BotForm): BotForm {
  return {
    ...form,
    name: form.name.trim(),
    description: form.description.trim(),
    system_prompt: form.system_prompt === null ? null : form.system_prompt.trim(),
    chat_model: form.chat_model === null ? null : form.chat_model.trim(),
    welcome_message: form.welcome_message.trim(),
    suggested_questions: form.suggested_questions.map((q) => q.trim()).filter(Boolean),
    theme: {
      ...form.theme,
      title: form.theme.title.trim(),
      launcher_label: form.theme.launcher_label?.trim() ? form.theme.launcher_label.trim() : null,
    },
  };
}

export function validateBotForm(form: BotForm): FieldError[] {
  const parsed = botFormSchema.safeParse(cleanBotForm(form));
  return parsed.success ? [] : zodFieldErrors(parsed.error);
}

export function isBotFormDirty(form: BotForm, bot: Bot): boolean {
  return JSON.stringify(cleanBotForm(form)) !== JSON.stringify(cleanBotForm(botToForm(bot)));
}

/** The error for one field. A nested field matches by prefix, so "theme" catches "theme.title". */
export function fieldMessage(errors: FieldError[], field: string): string | undefined {
  return errors.find((e) => e.field === field)?.message;
}

export function activeKeys(keys: BotKey[]): BotKey[] {
  return keys.filter((k) => k.revoked_at === null);
}

/** Reads `details.missing` from a BOT_NOT_READY error. Unknown values are ignored. */
export function missingFromDetails(details: unknown): BotMissing[] {
  const missing = (details as { missing?: unknown } | null)?.missing;
  if (!Array.isArray(missing)) return [];
  return missing.filter((m): m is BotMissing => m === "documents" || m === "keys" || m === "origins");
}

/** Reads the offending address from an INVALID_ORIGIN error, if the backend sent one. */
export function offendingOrigin(details: unknown): string | null {
  if (typeof details === "string") return details;
  const d = details as { origin?: unknown; value?: unknown; input?: unknown } | null;
  for (const candidate of [d?.origin, d?.value, d?.input]) {
    if (typeof candidate === "string" && candidate) return candidate;
  }
  return null;
}

export type OriginCheck = { ok: true; origin: string } | { ok: false; reason: "empty" | "scheme" | "invalid" | "path" | "wildcard" };

/**
 * A friendly pre-check that mirrors the backend rule (scheme://host[:port], lower case, http or https,
 * no path, no wildcard). The backend stays the authority; this only saves a round trip and normalises.
 */
export function normalizeOrigin(input: string): OriginCheck {
  const value = input.trim();
  if (!value) return { ok: false, reason: "empty" };
  if (value.includes("*")) return { ok: false, reason: "wildcard" };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return { ok: false, reason: "scheme" };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { ok: false, reason: "scheme" };
  if (!url.hostname || url.username || url.password) return { ok: false, reason: "invalid" };
  if ((url.pathname !== "/" && url.pathname !== "") || url.search || url.hash) return { ok: false, reason: "path" };
  return { ok: true, origin: url.origin };
}

/** Replaces the key placeholder in the snippet. Without a key the placeholder is kept. */
export function fillSnippet(template: string, key: string | null): string {
  return key ? template.split(KEY_PLACEHOLDER).join(key) : template;
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Black or white text, whichever reads better on the given `#rrggbb` background (WCAG luminance). */
export function readableTextColor(hex: string): "#ffffff" | "#111827" {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return "#ffffff";
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luminance = 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  return luminance > 0.4 ? "#111827" : "#ffffff";
}