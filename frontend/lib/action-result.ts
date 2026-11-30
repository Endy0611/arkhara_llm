import { ApiError } from "@/lib/api";
import { readableMessage } from "@/lib/error-messages";
import type { FieldError } from "@/lib/validation";
import type { ActionResult } from "@/types/action";

export function ok<T>(data: T): ActionResult<T> {
  return { success: true, data, error: null };
}

export function fail<T = never>(code: string, message?: string | null, details: unknown = null): ActionResult<T> {
  return { success: false, data: null, error: { code, message: readableMessage(code, message), details } };
}

export function invalid<T = never>(fields: FieldError[], code = "VALIDATION_ERROR"): ActionResult<T> {
  return fail<T>(code, fields[0]?.message ?? null, fields);
}

/** Runs a service call and converts every failure into an error result. Actions never throw. */
export async function run<T>(call: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return ok(await call());
  } catch (error) {
    if (error instanceof ApiError) return fail<T>(error.code, error.message, error.details);
    return fail<T>("INTERNAL_ERROR");
  }
}
