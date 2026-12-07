import { ApiError } from "@/lib/api";
import { requireOwner } from "@/lib/auth-guard";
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

/**
 * Runs a service call and converts every failure into an error result. Actions never throw.
 * Every server action goes through here, so this is where the session is checked (actions are public POST endpoints).
 */
export async function run<T>(call: () => Promise<T>): Promise<ActionResult<T>> {
  if (!(await requireOwner())) return fail<T>("UNAUTHORIZED");
  return execute(call);
}

/** Like run(), for admin-only actions (system settings, tools): a signed-in `user` gets FORBIDDEN. */
export async function runAdmin<T>(call: () => Promise<T>): Promise<ActionResult<T>> {
  const session = await requireOwner();
  if (!session) return fail<T>("UNAUTHORIZED");
  if (session.role !== "admin") return fail<T>("FORBIDDEN");
  return execute(call);
}

async function execute<T>(call: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return ok(await call());
  } catch (error) {
    if (error instanceof ApiError) return fail<T>(error.code, error.message, error.details);
    return fail<T>("INTERNAL_ERROR");
  }
}
