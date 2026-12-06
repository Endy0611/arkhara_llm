import { expect, test } from "@playwright/test";

import { BACKEND_ORIGIN, INTERNAL_HEADERS, OWNER_EMAIL, OWNER_PASSWORD } from "./auth-constants";

/** Sign-in protection (docs/production.md section 4). Runs WITHOUT the stored session; the owner exists already. */
test.use({ storageState: { cookies: [], origins: [] } });

const GENERIC = "Sign-in failed. Check your email and password, or wait a moment and try again.";

test("signed-out visitors are sent to /login with the page they wanted", async ({ page }) => {
  await page.goto("/documents?x=1");
  await expect(page).toHaveURL(/\/login\?next=%2Fdocuments%3Fx%3D1$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/); // the landing page stays public
});

test("protected API routes answer 401 JSON when signed out", async ({ request }) => {
  const backup = await request.get("/api/backup");
  expect(backup.status()).toBe(401);
  expect((await backup.json()).error.code).toBe("UNAUTHORIZED");
  const state = await request.get("/api/auth/state");
  expect(state.headers()["cache-control"]).toContain("no-store");
  expect(await state.json()).toEqual({ ownerExists: true, signedIn: false });
});

test("setup is gone and the sign-up endpoint refuses once the owner exists", async ({ page, request, baseURL }) => {
  await page.goto("/setup");
  await expect(page).toHaveURL(/\/login$/);
  const signUp = await request.post("/api/auth/sign-up/email", {
    data: { email: "intruder@e2e.test", password: "another long password", name: "X" },
    headers: { Origin: baseURL! },
  });
  expect(signUp.status()).toBe(403);
});

test("a wrong password shows only the generic message", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(OWNER_EMAIL);
  await page.getByLabel("Password").fill("not the right password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveText(GENERIC);
  await expect(page).toHaveURL(/\/login$/);
});

test("sign in lands on the next page, and sign out ends the session", async ({ page }) => {
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings$/);
  await page.getByLabel("Email").fill(OWNER_EMAIL);
  await page.getByLabel("Password").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByText(`Signed in as ${OWNER_EMAIL}.`)).toBeVisible();

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/backup")).status()).toBe(401);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
});

test("the backend refuses direct calls without the internal token", async ({ request }) => {
  const direct = await request.get(`${BACKEND_ORIGIN}/api/v1/documents`);
  expect(direct.status()).toBe(401);
  expect((await direct.json()).error.code).toBe("UNAUTHORIZED");
  expect((await request.get(`${BACKEND_ORIGIN}/api/v1/documents`, { headers: INTERNAL_HEADERS })).status()).toBe(200);
  expect((await request.get(`${BACKEND_ORIGIN}/health`)).status()).toBe(200);
  expect((await request.get(`${BACKEND_ORIGIN}/public/v1/widget.js`)).status()).toBe(200);
});