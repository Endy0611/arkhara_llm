import { expect, test, type Page } from "@playwright/test";

/** The public landing page. No session: it must keep working once sign-in protects the app. */
test.use({ storageState: { cookies: [], origins: [] } });

const story = (page: Page) => page.getByTestId("scroll-story");

async function scrollToProgress(page: Page, progress: number) {
  await page.evaluate((p) => {
    const track = document.querySelector<HTMLElement>(".story-track")!;
    const range = track.offsetHeight - window.innerHeight;
    window.scrollTo({ top: track.getBoundingClientRect().top + window.scrollY + range * p, behavior: "instant" });
  }, progress);
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test("desktop: scrolling scrubs frames and changes chapters", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const frames: string[] = [];
  page.on("request", (r) => r.url().includes("/frames/hero/") && frames.push(r.url()));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your documents. Your knowledge. Your local AI.");
  await expect(story(page)).toHaveAttribute("data-mode", "scrub");
  await expect(story(page)).toHaveAttribute("data-set", "desktop");
  await expect.poll(() => frames.some((u) => u.includes("/desktop/frame-0001.webp"))).toBe(true);
  const nav = page.getByRole("banner").getByRole("navigation").first();
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "location");

  await scrollToProgress(page, 0.62);
  await expect.poll(async () => Number(await story(page).getAttribute("data-frame-index"))).toBeGreaterThan(100);
  const retrieve = page.locator('[data-chapter="retrieve"]');
  await expect.poll(async () => Number(await retrieve.evaluate((el) => getComputedStyle(el).opacity))).toBeGreaterThan(0.9);
  expect(Number(await page.locator('[data-chapter="hero"]').evaluate((el) => getComputedStyle(el).opacity))).toBe(0);
  await noHorizontalOverflow(page);
  await page.locator("#features").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
  await expect(nav.getByRole("link", { name: "Features" })).toHaveAttribute("aria-current", "location");
});

test("header call to action follows the sign-in state", async ({ page }) => {
  await page.route("**/api/auth/state", (route) =>
    route.fulfill({ json: { signedIn: false, registrationOpen: true, emailEnabled: false } }),
  );
  await page.goto("/");
  const banner = page.getByRole("banner");
  await expect(banner.getByTestId("auth-cta")).toHaveAttribute("href", "/register"); // Get started
  await expect(banner.getByTestId("auth-cta")).toHaveText("Get started");
  await expect(banner.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  await expect(page.getByTestId("scroll-story").getByTestId("auth-cta")).toHaveText("Create account");
  await page.unroute("**/api/auth/state");
  await page.route("**/api/auth/state", (route) =>
    route.fulfill({ json: { signedIn: true, registrationOpen: true, emailEnabled: false } }),
  );
  await page.reload();
  await expect(page.getByRole("banner").getByTestId("auth-cta")).toHaveAttribute("href", "/dashboard");
  await page.unroute("**/api/auth/state");
  await page.route("**/api/auth/state", (route) => route.abort());
  await page.reload();
  await expect(page.getByRole("banner").getByTestId("auth-cta")).toHaveAttribute("href", "/login");
});

test("language switch changes the hero headline", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: /Language/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ឯកសាររបស់អ្នក");
  await expect(page.locator("html")).toHaveAttribute("lang", "km");
});

test.describe("reduced motion", () => {
  test("shows the poster and the stacked chapters without loading frames", async ({ page }) => {
    const frames: string[] = [];
    page.on("request", (r) => /\/frames\/hero\/(desktop|mobile)\//.test(r.url()) && frames.push(r.url()));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(story(page)).toHaveAttribute("data-mode", "static");
    await expect(page.locator(".story-poster img")).toBeVisible();
    await expect(page.locator(".story-canvas")).toBeHidden();
    await expect(page.locator('[data-chapter="publish"]')).toHaveCSS("opacity", "1");
    await expect(page.locator('[data-chapter="publish"]')).toHaveCSS("position", "relative");
    await page.waitForTimeout(500);
    expect(frames).toEqual([]);
  });
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("uses the portrait frame set and does not overflow", async ({ page }) => {
    const frames: string[] = [];
    page.on("request", (r) => r.url().includes("/frames/hero/") && frames.push(r.url()));
    await page.goto("/");
    await expect(story(page)).toHaveAttribute("data-set", "mobile");
    await expect.poll(() => frames.some((u) => u.includes("/mobile/frame-0001.webp"))).toBe(true);
    expect(frames.some((u) => u.includes("/desktop/"))).toBe(false);
    await noHorizontalOverflow(page);
    await page.setViewportSize({ width: 360, height: 740 });
    await noHorizontalOverflow(page);
  });
});