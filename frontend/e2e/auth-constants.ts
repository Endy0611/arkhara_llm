/** Shared by playwright.config.ts, the owner setup and the specs. Test-only values, never real secrets. */
export const OWNER_EMAIL = "owner@e2e.test";
export const OWNER_PASSWORD = "e2e correct horse battery";
export const INTERNAL_TOKEN = "e2e-internal-token-not-a-real-secret-0123456789";
export const STORAGE_STATE = "e2e/.auth/owner.json";
export const BACKEND_ORIGIN = "http://127.0.0.1:8011";
export const INTERNAL_HEADERS = { "X-Internal-Token": INTERNAL_TOKEN };