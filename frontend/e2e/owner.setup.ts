import { expect, test as setup } from "@playwright/test";

import { OWNER_EMAIL, OWNER_PASSWORD, STORAGE_STATE } from "./auth-constants";

/** Runs before every other spec: creates the one owner through /setup and stores the signed-in session. */
setup("create the owner through /setup", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/setup$/); // dashboard -> /login -> /setup while no owner exists
  await page.getByLabel("Email").fill(OWNER_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(OWNER_PASSWORD);
  await page.getByLabel("Confirm password").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.context().storageState({ path: STORAGE_STATE });
});