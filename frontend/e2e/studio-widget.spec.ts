import { expect, test, type APIRequestContext } from "@playwright/test";

import { INTERNAL_HEADERS } from "./auth-constants";

/**
 * The whole product loop: build a bot in the Studio, publish it, copy the snippet, paste it on a customer website,
 * and chat through the real widget. Also proves that a website that is not on the allowed list cannot use the bot.
 * Needs the backend e2e server (8011), the app (3100) and the pretend websites (3200 allowed, 3201 not allowed).
 */
const BACKEND = "http://127.0.0.1:8011/api/v1";

async function ensureSampleReady(request: APIRequestContext) {
  const added = await request.post(`${BACKEND}/documents/sample`, { headers: INTERNAL_HEADERS });
  expect([200, 409]).toContain(added.status()); // 409 = another test already added it
  await expect
    .poll(async () => {
      const list = await (await request.get(`${BACKEND}/documents?status=READY`, { headers: INTERNAL_HEADERS })).json();
      return list.items.some((d: { filename: string }) => d.filename === "akkhara-sample.pdf");
    }, { timeout: 60_000 })
    .toBe(true);
}

function parseSnippet(snippet: string) {
  const attr = (name: string) => new RegExp(`${name}="([^"]+)"`).exec(snippet)?.[1] ?? "";
  return { src: attr("src"), bot: attr("data-bot"), key: attr("data-key") };
}

test("build a bot in the Studio, publish it, and chat through the widget on another website", async ({ page, browser, request }) => {
  await ensureSampleReady(request);

  // 1. Create the bot.
  await page.goto("/studio");
  await page.getByRole("button", { name: "New bot" }).first().click();
  await page.getByLabel("Name").fill("E2E support bot");
  await page.getByRole("button", { name: "Create bot" }).click();
  await page.waitForURL(/\/studio\/[0-9a-f-]{36}/);

  // 2. Knowledge: attach the sample document.
  await page.getByRole("tab", { name: "Knowledge" }).click();
  await page.getByRole("checkbox", { name: /akkhara-sample\.pdf/ }).check();
  await page.getByRole("button", { name: "Save documents" }).click();
  await expect(page.getByText("Documents saved").first()).toBeVisible();

  // 3. Publish: allow one website, create a key, read the snippet, publish.
  await page.getByRole("tab", { name: "Publish" }).click();
  await page.getByLabel("Website address").fill("http://localhost:3200");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Save websites" }).click();
  await expect(page.getByText("Allowed websites saved").first()).toBeVisible();

  await page.getByRole("button", { name: "Create key" }).click();
  const key = (await page.getByTestId("new-key").textContent())?.trim() ?? "";
  expect(key).toMatch(/^pk_live_/);
  const snippet = (await page.getByTestId("embed-snippet").textContent()) ?? "";
  expect(snippet).toContain(key); // the fresh key replaced the placeholder
  await page.getByRole("button", { name: "I have copied it" }).click();

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Bot published").first()).toBeVisible();

  // 4. A customer website pastes the snippet. The bubble appears and answers from the bot's documents.
  const { src, bot, key: snippetKey } = parseSnippet(snippet);
  expect(src).toMatch(/\/public\/v1\/widget\.js$/);
  const q = new URLSearchParams({ src, bot, key: snippetKey }).toString();

  const customer = await browser.newPage();
  await customer.goto(`http://localhost:3200/?${q}`);
  await customer.getByRole("button", { name: "Open chat" }).click();
  await customer.getByRole("textbox").fill("What is dependency injection?");
  await customer.getByRole("button", { name: "Send" }).click();
  // The answer also exists once more in a hidden live region for screen readers, so look at the visible paragraph.
  await expect(customer.getByRole("paragraph").filter({ hasText: "Dependency injection supplies objects from outside" })).toBeVisible({
    timeout: 30_000,
  });
  // Sources are shown to visitors (document and page), never the internal chunk ids or distances.
  await expect(customer.getByText(/akkhara-sample\.pdf/).first()).toBeVisible();
  await expect(customer.getByText("[SOURCE")).toHaveCount(0); // citations show as a compact [1], not the raw model syntax
  await expect(customer.getByText(/cosine|chunk_id|distance/i)).toHaveCount(0);

  // 5. A website that is NOT on the allowed list cannot use the bot.
  const stranger = await browser.newPage();
  await stranger.goto(`http://localhost:3201/?${q}`);
  const refused = await stranger.request.get(`http://127.0.0.1:8011/public/v1/bots/${bot}/config`, {
    headers: { "X-Bot-Key": snippetKey, Origin: "http://localhost:3201" },
  });
  expect(refused.status()).toBe(403);
  const allowed = await stranger.request.get(`http://127.0.0.1:8011/public/v1/bots/${bot}/config`, {
    headers: { "X-Bot-Key": snippetKey, Origin: "http://localhost:3200" },
  });
  expect(allowed.status()).toBe(200);
  expect(allowed.headers()["access-control-allow-origin"]).toBe("http://localhost:3200");
  expect(refused.headers()["access-control-allow-origin"]).toBeUndefined();
  // A wrong key is rejected even from the allowed website.
  const wrongKey = await stranger.request.get(`http://127.0.0.1:8011/public/v1/bots/${bot}/config`, {
    headers: { "X-Bot-Key": "pk_live_" + "x".repeat(43), Origin: "http://localhost:3200" },
  });
  expect(wrongKey.status()).toBe(401);

  // 6. Kill switch: disabling the bot stops visitors at once.
  await page.getByRole("button", { name: "Disable bot" }).click();
  await page.getByRole("button", { name: "Disable bot" }).last().click();
  await expect(page.getByText("Bot disabled").first()).toBeVisible();
  const afterDisable = await request.get(`${BACKEND.replace("/api/v1", "")}/public/v1/bots/${bot}/config`, {
    headers: { "X-Bot-Key": snippetKey, Origin: "http://localhost:3200" },
  });
  expect(afterDisable.status()).toBe(403);
});