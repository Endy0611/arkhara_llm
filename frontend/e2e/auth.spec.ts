import { expect, test } from "@playwright/test";

import {
  BACKEND_ORIGIN,
  INTERNAL_HEADERS,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  ownerHeaders,
  USER_EMAIL,
  USER_PASSWORD,
} from "./auth-constants";

/** Accounts and sign-in protection (docs/multi-user.md). Runs WITHOUT the stored session; the admin exists already. */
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
  expect(await state.json()).toEqual({ signedIn: false, registrationOpen: true, emailEnabled: true });
});

test("/setup is gone; a second account registers as a normal user and cannot use admin settings", async ({ page }) => {
  await page.goto("/setup");
  await expect(page).toHaveURL(/\/register$/);
  await page.getByLabel("Name").fill("E2E User");
  await page.getByLabel("Email").fill(USER_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(USER_PASSWORD);
  await page.getByLabel("Confirm password").fill(USER_PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect((await (await page.request.get("/api/auth/get-session")).json()).user.role).toBe("user");

  await page.goto("/settings");
  await expect(page.getByText(`Signed in as ${USER_EMAIL}.`)).toBeVisible();
  await expect(page.getByText("Models, tools and other system settings are managed by the administrator.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save settings" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Account" })).toHaveAttribute("href", "/settings");
  const backup = await page.request.get("/api/backup");
  expect(backup.status()).toBe(403);
  expect((await backup.json()).error.code).toBe("FORBIDDEN");
});

test("login links lead to Forgot password and Create one; reset shows only a neutral message", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("link", { name: "Create one" })).toHaveAttribute("href", "/register");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  const neutral = "If an account exists for that email, we sent a link to reset the password. Check your inbox.";
  for (const email of ["nobody@e2e.test", OWNER_EMAIL]) {
    await page.reload();
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status").filter({ hasText: /\S/ })).toHaveText(neutral);
  }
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

test("the backend refuses direct calls without the internal token or the user identity", async ({ request }) => {
  const direct = await request.get(`${BACKEND_ORIGIN}/api/v1/documents`);
  expect(direct.status()).toBe(401);
  expect((await direct.json()).error.code).toBe("UNAUTHORIZED");
  expect((await request.get(`${BACKEND_ORIGIN}/api/v1/documents`, { headers: INTERNAL_HEADERS })).status()).toBe(401);
  expect((await request.get(`${BACKEND_ORIGIN}/api/v1/documents`, { headers: ownerHeaders() })).status()).toBe(200);
  expect((await request.get(`${BACKEND_ORIGIN}/health`)).status()).toBe(200);
  expect((await request.get(`${BACKEND_ORIGIN}/public/v1/widget.js`)).status()).toBe(200);
});