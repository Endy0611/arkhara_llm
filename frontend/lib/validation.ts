import { z } from "zod";

import { LIMITS } from "@/lib/limits";

export const uuidSchema = z.uuid();

export const settingsSchema = z
  .object({
    chat_model: z.string().trim().min(1, "Choose a chat model.").max(LIMITS.modelNameMax),
    temperature: z.number().min(LIMITS.temperature.min).max(LIMITS.temperature.max),
    top_k: z.number().int().min(LIMITS.topK.min).max(LIMITS.topK.max),
    max_context_characters: z
      .number()
      .int()
      .min(LIMITS.maxContextCharacters.min)
      .max(LIMITS.maxContextCharacters.max),
    chunk_size: z.number().int().min(LIMITS.chunkSize.min).max(LIMITS.chunkSize.max),
    chunk_overlap: z.number().int().min(0),
    system_prompt: z.string().trim().min(1, "The system prompt cannot be empty.").max(LIMITS.systemPromptMax),
  })
  .strict()
  .refine((v) => v.chunk_overlap * 2 < v.chunk_size, {
    path: ["chunk_overlap"],
    message: "Chunk overlap must be less than half of the chunk size.",
  });

export const askQuestionSchema = z
  .object({
    question: z.string().trim().min(1, "Type a question.").max(LIMITS.questionMax),
    document_scope: z.enum(["all", "selected"]),
    document_ids: z.array(uuidSchema).max(50),
    top_k: z.number().int().min(LIMITS.topK.min).max(LIMITS.topK.max).optional(),
  })
  .strict()
  .refine((v) => (v.document_scope === "selected" ? v.document_ids.length > 0 : v.document_ids.length === 0), {
    path: ["document_ids"],
    message: "Select at least one document, or search all documents.",
  });

export const titleSchema = z.string().trim().min(1, "Enter a title.").max(LIMITS.conversationTitleMax);

export interface FieldError {
  field: string;
  message: string;
}

export function zodFieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.map((issue) => ({ field: issue.path.join(".") || "form", message: issue.message }));
}
