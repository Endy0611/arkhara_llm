"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, invalid, run } from "@/lib/action-result";
import { LIMITS } from "@/lib/limits";
import { uuidSchema, zodFieldErrors } from "@/lib/validation";
import * as documentService from "@/services/document.service";
import type { ActionResult } from "@/types/action";
import type {
  ChunkList,
  DocumentInfo,
  DocumentList,
  DocumentPreview,
  ReprocessAllResult,
  ReprocessResult,
  UploadResult,
} from "@/types/document";

const listSchema = z
  .object({
    page: z.number().int().min(1).optional(),
    size: z.number().int().min(1).max(100).optional(),
    search: z.string().trim().max(LIMITS.searchMax).optional(),
    status: z.enum(["PROCESSING", "READY", "FAILED"]).optional(),
  })
  .strict();

export async function listDocumentsAction(input: unknown = {}): Promise<ActionResult<DocumentList>> {
  const parsed = listSchema.safeParse(input);
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  return run(() => documentService.listDocuments({ ...parsed.data, search: parsed.data.search || undefined }));
}

function checkId(id: unknown): string | null {
  const parsed = uuidSchema.safeParse(id);
  return parsed.success ? parsed.data : null;
}

export async function getDocumentAction(id: string): Promise<ActionResult<DocumentInfo>> {
  const valid = checkId(id);
  if (!valid) return fail("DOCUMENT_NOT_FOUND");
  return run(() => documentService.getDocument(valid));
}

export async function getDocumentChunksAction(id: string, page = 1, size = 20): Promise<ActionResult<ChunkList>> {
  const valid = checkId(id);
  if (!valid) return fail("DOCUMENT_NOT_FOUND");
  const safePage = Math.max(1, Math.floor(page));
  const safeSize = Math.min(100, Math.max(1, Math.floor(size)));
  return run(() => documentService.getDocumentChunks(valid, safePage, safeSize));
}

export async function getDocumentPreviewAction(id: string): Promise<ActionResult<DocumentPreview>> {
  const valid = checkId(id);
  if (!valid) return fail("DOCUMENT_NOT_FOUND");
  return run(() => documentService.getDocumentPreview(valid));
}

export async function uploadDocumentsAction(formData: FormData): Promise<ActionResult<UploadResult>> {
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size >= 0);
  if (files.length === 0) return fail("VALIDATION_ERROR", "Select at least one PDF to upload.");
  if (files.length > LIMITS.uploadMaxFiles) {
    return fail("INVALID_FILE", `Upload at most ${LIMITS.uploadMaxFiles} files at a time.`);
  }
  const result = await run(() => documentService.uploadDocuments(files));
  if (result.success) revalidatePath("/documents");
  return result;
}

export async function reprocessDocumentAction(id: string): Promise<ActionResult<ReprocessResult>> {
  const valid = checkId(id);
  if (!valid) return fail("DOCUMENT_NOT_FOUND");
  return run(() => documentService.reprocessDocument(valid));
}

export async function deleteDocumentAction(id: string): Promise<ActionResult<null>> {
  const valid = checkId(id);
  if (!valid) return fail("DOCUMENT_NOT_FOUND");
  const result = await run(async () => {
    await documentService.deleteDocument(valid);
    return null;
  });
  if (result.success) revalidatePath("/documents");
  return result;
}

export async function addSampleDocumentAction(): Promise<ActionResult<UploadResult>> {
  const result = await run(() => documentService.addSampleDocument());
  if (result.success) revalidatePath("/documents");
  return result;
}

export async function reprocessAllDocumentsAction(): Promise<ActionResult<ReprocessAllResult>> {
  const result = await run(() => documentService.reprocessAllDocuments());
  if (result.success) revalidatePath("/documents");
  return result;
}