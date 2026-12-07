import fs from "node:fs";

/** Shared by playwright.config.ts, the owner setup and the specs. Test-only values, never real secrets. */
export const OWNER_EMAIL = "owner@e2e.test";
export const OWNER_PASSWORD = "e2e correct horse battery";
export const USER_EMAIL = "user@e2e.test";
export const USER_PASSWORD = "e2e second user long password";
export const INTERNAL_TOKEN = "e2e-internal-token-not-a-real-secret-0123456789";
export const STORAGE_STATE = "e2e/.auth/owner.json";
export const OWNER_ID_FILE = "e2e/.auth/owner-id.txt";
export const BACKEND_ORIGIN = "http://127.0.0.1:8011";
export const INTERNAL_HEADERS = { "X-Internal-Token": INTERNAL_TOKEN };

/** Direct backend calls on behalf of the admin created by owner.setup.ts (docs/multi-user.md identity headers). */
export function ownerHeaders(): Record<string, string> {
  return { ...INTERNAL_HEADERS, "X-User-Id": fs.readFileSync(OWNER_ID_FILE, "utf8").trim(), "X-User-Role": "admin" };
}