import { z } from "zod";

import { LIMITS } from "@/lib/limits";
import { uuidSchema } from "@/lib/validation";

const B = LIMITS.bot;

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const botNameSchema = z.string().trim().min(1, "Enter a name.").max(B.nameMax, `Use at most ${B.nameMax} characters.`);
export const botDescriptionSchema = z.string().trim().max(B.descriptionMax, `Use at most ${B.descriptionMax} characters.`);

export const createBotSchema = z
  .object({ name: botNameSchema, description: botDescriptionSchema.optional() })
  .strict();

export const botThemeSchema = z
  .object({
    primary_color: z.string().regex(HEX_COLOR, "Use a colour like #2563eb (six hex digits)."),
    position: z.enum(["bottom-right", "bottom-left"]),
    title: z.string().trim().min(1, "Enter a title.").max(B.themeTitleMax, `Use at most ${B.themeTitleMax} characters.`),
    launcher_label: z
      .string()
      .trim()
      .min(1)
      .max(B.launcherLabelMax, `Use at most ${B.launcherLabelMax} characters.`)
      .nullable(),
  })
  .strict();

export const botFormSchema = z
  .object({
    name: botNameSchema,
    description: botDescriptionSchema,
    system_prompt: z.string().trim().min(1, "The prompt cannot be empty. Turn on the default prompt instead.").max(LIMITS.systemPromptMax).nullable(),
    chat_model: z.string().trim().min(1, "Choose a model, or use the global one.").max(LIMITS.modelNameMax).nullable(),
    temperature: z.number().min(LIMITS.temperature.min).max(LIMITS.temperature.max),
    top_k: z.number().int().min(LIMITS.topK.min).max(LIMITS.topK.max),
    welcome_message: z.string().trim().max(B.welcomeMax, `Use at most ${B.welcomeMax} characters.`),
    suggested_questions: z
      .array(z.string().trim().min(1).max(B.suggestedQuestionMax, `Use at most ${B.suggestedQuestionMax} characters.`))
      .max(B.suggestedQuestions, `Add at most ${B.suggestedQuestions} suggested questions.`),
    language: z.enum(["auto", "en", "km"]),
    show_sources: z.boolean(),
    theme: botThemeSchema,
  })
  .strict();

export const documentIdsSchema = z
  .object({ document_ids: z.array(uuidSchema).max(B.documentsMax, `A bot can use at most ${B.documentsMax} documents.`) })
  .strict();

/**
 * Only shape and length are checked here. Whether an address is a valid origin is decided by the backend
 * (INVALID_ORIGIN, with the offending value), so the two can never disagree.
 */
export const originsSchema = z
  .object({
    origins: z
      .array(z.string().trim().min(1, "Enter a website address.").max(B.originMax))
      .max(B.originsMax, `Add at most ${B.originsMax} websites.`),
  })
  .strict();

export const botStatusSchema = z.object({ status: z.enum(["DRAFT", "PUBLISHED", "DISABLED"]) }).strict();

export const playgroundSchema = z
  .object({
    question: z.string().trim().min(1, "Type a question.").max(LIMITS.questionMax),
    conversation_id: uuidSchema.optional(),
  })
  .strict();