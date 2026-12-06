import { expect, test } from "@playwright/test";

/**
 * One journey through the product: first-run checklist -> sample PDF -> ask -> citation -> real PDF page
 * -> export -> Khmer interface. State is shared on purpose (one backend, one database).
 */
test("upload the sample, ask a question, check the citation and the PDF page", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("អក្ខរា");

  // First run: the checklist offers the sample PDF.
  const checklist = page.getByTestId("setup-checklist");
  await expect(checklist).toBeVisible();
  await checklist.getByRole("button", { name: "Try the sample PDF" }).click();

  // The sample is indexed in the background and becomes Ready.
  await page.goto("/documents");
  const row = page.getByRole("row", { name: /akkhara-sample\.pdf/ });
  await expect(row).toBeVisible();
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 60_000 });

  // Ask a question. The fake model streams a canned answer that cites [SOURCE 1].
  await page.getByRole("button", { name: "New Chat" }).first().click();
  await page.waitForURL(/\/chat\/[0-9a-f-]{36}/);
  await page.getByRole("textbox", { name: "Question" }).fill("What is the internal ticket code for laptop repairs?");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByText("Dependency injection supplies objects from outside")).toBeVisible();
  const citation = page.getByRole("button", { name: "Open source 1" }).first();
  await expect(citation).toBeVisible();

  // Citation -> Retrieval Inspector -> the real PDF page with the passage highlighted.
  await citation.click();
  await expect(page.getByText(/Cosine distance: \d\.\d+/).first()).toBeVisible();
  await page.getByRole("button", { name: "View page" }).first().click();
  const pageImage = page.getByRole("img", { name: /PDF page \d+ of akkhara-sample\.pdf/ });
  await expect(pageImage).toBeVisible();
  await expect.poll(() => pageImage.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(100);
  await page.keyboard.press("Escape");

  // Export the conversation as Markdown.
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export/ }).click();
  expect((await download).suggestedFilename()).toMatch(/\.md$/);

  // Switch the interface to Khmer.
  await page.getByRole("button", { name: /^Language/ }).click();
  await expect(page.getByRole("link", { name: "ឯកសារ" }).first()).toBeVisible();
});

test("the backup download is a zip", async ({ request }) => {
  const response = await request.get("/api/backup");
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("application/zip");
  expect((await response.body()).subarray(0, 2).toString()).toBe("PK");
});