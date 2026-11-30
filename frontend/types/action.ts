export interface ActionErrorInfo {
  code: string;
  message: string;
  details: unknown;
}

export type ActionResult<T> =
  | { success: true; data: T; error: null }
  | { success: false; data: null; error: ActionErrorInfo };
