import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

import { INTERNAL_TOKEN, STORAGE_STATE } from "./e2e/auth-constants";

/**
 * End-to-end tests drive the real Next.js app against the real FastAPI app with a FAKE Ollama
 * (backend/scripts/e2e_server.py), so no model is needed and answers are canned text.
 * The "setup" project registers the first account (the admin) first; the other specs reuse its session.
 * Run: pnpm e2e   (needs `uv` on PATH and `pnpm exec playwright install chromium` once)
 */
const BACKEND_PORT = 8011;
const FRONTEND_PORT = 3100;
const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "akkhara-e2e-"));
const authDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "akkhara-e2e-auth-"));

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${FRONTEND_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /owner\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], storageState: STORAGE_STATE },
      dependencies: ["setup"],
    },
  ],
  webServer: [
    {
      command: "uv run python scripts/e2e_server.py",
      cwd: "../backend",
      url: `http://127.0.0.1:${BACKEND_PORT}/health`,
      env: {
        E2E_STORAGE_DIR: storageDir,
        E2E_PORT: String(BACKEND_PORT),
        E2E_FRONTEND_ORIGIN: `http://localhost:${FRONTEND_PORT}`,
        E2E_INTERNAL_TOKEN: INTERNAL_TOKEN,
      },
      timeout: 120_000,
      reuseExistingServer: false,
    },
    {
      // A pretend customer website on 3200 (allowed origin) and 3201 (not allowed) for the widget journey.
      command: "node e2e/host-server.mjs",
      url: "http://localhost:3200",
      timeout: 30_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `pnpm build && pnpm start --port ${FRONTEND_PORT}`,
      url: `http://localhost:${FRONTEND_PORT}`,
      env: {
        API_BASE_URL: `http://127.0.0.1:${BACKEND_PORT}/api/v1`,
        INTERNAL_API_TOKEN: INTERNAL_TOKEN,
        // `next start` is production mode: a long secret is required. Test-only value.
        AUTH_SECRET: "e2e-auth-secret-not-for-real-use-0123456789abcdef",
        AUTH_URL: `http://localhost:${FRONTEND_PORT}`,
        AUTH_DATA_DIR: authDataDir, // fresh: every run starts without an account
        // A closed local port: reset emails "send" (and fail quietly), so the page shows the real neutral message.
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: "2599",
        SMTP_FROM: "Akkhara E2E <no-reply@e2e.test>",
      },
      timeout: 300_000,
      reuseExistingServer: false,
    },
  ],
});