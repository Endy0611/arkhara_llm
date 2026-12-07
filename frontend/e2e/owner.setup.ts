import fs from "node:fs";

import { expect, test as setup } from "@playwright/test";

import { OWNER_EMAIL, OWNER_ID_FILE, OWNER_PASSWORD, STORAGE_STATE } from "./auth-constants";

/** Runs before every other spec: registers the first account (the admin) and stores the signed-in session. */
setup("register the first account, which becomes the admin", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  await page.getByRole("link", { name: "Create one" }).click();
  await expect(page).toHaveURL(/\/register$/);
  await page.getByLabel("Name").fill("E2E Admin");
  await page.getByLabel("Email").fill(OWNER_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(OWNER_PASSWORD);
  await page.getByLabel("Confirm password").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const session = await (await page.request.get("/api/auth/get-session")).json();
  expect(session.user.role).toBe("admin");
  fs.mkdirSync("e2e/.auth", { recursive: true });
  fs.writeFileSync(OWNER_ID_FILE, session.user.id);
  await page.context().storageState({ path: STORAGE_STATE });
});