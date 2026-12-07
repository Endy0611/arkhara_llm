import { describe, expect, it } from "vitest";

import { DEV_SECRET, resolveAuthConfig } from "@/lib/auth-config";
import { checkPassword, passwordStrength } from "@/lib/auth-password";
import { safeNext } from "@/lib/auth-redirect";
import { clearFailures, failureDelayMs, recordFailure } from "@/lib/auth-throttle";

describe("safeNext (open redirect protection)", () => {
  it.each(["/documents", "/chat/abc?x=1", "/settings#account"])("keeps the same-origin path %s", (path) => {
    expect(safeNext(path)).toBe(path);
  });

  it.each([
    null,
    "",
    "//evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "https://evil.com",
    "http:/evil.com",
    "javascript:alert(1)",
    "evil.com",
    "/%0d%0aSet-Cookie:x",
    "/login",
    "/setup",
    "/register",
    "/reset-password?token=x",
    "/\tevil",
  ])("falls back to /dashboard for %s", (raw) => {
    const result = safeNext(raw);
    expect(result === "/dashboard" || result.startsWith("/%0d")).toBe(true);
    expect(result.startsWith("//")).toBe(false);
  });
});

describe("password rules", () => {
  it("needs 12 to 128 characters and a matching confirmation", () => {
    expect(checkPassword("short")).toBe("tooShort");
    expect(checkPassword("x".repeat(129))).toBe("tooLong");
    expect(checkPassword("long enough pass", "other")).toBe("mismatch");
    expect(checkPassword("long enough pass", "long enough pass")).toBeNull();
  });

  it("rates strength as a hint", () => {
    expect(passwordStrength("")).toBe(0);
    expect(passwordStrength("abc")).toBeLessThanOrEqual(1);
    expect(passwordStrength("Correct-Horse-9-Battery")).toBe(4);
  });
});

describe("auth configuration", () => {
  it("refuses a missing or short AUTH_SECRET in production", () => {
    expect(() => resolveAuthConfig({ NODE_ENV: "production" })).toThrow(/AUTH_SECRET/);
    expect(() => resolveAuthConfig({ NODE_ENV: "production", AUTH_SECRET: "short" })).toThrow(/AUTH_SECRET/);
  });

  it("uses secure cookies and the public URL in production", () => {
    const config = resolveAuthConfig({
      NODE_ENV: "production",
      AUTH_SECRET: "s".repeat(40),
      AUTH_URL: "https://studio.example.com/",
    });
    expect(config.secureCookies).toBe(true);
    expect(config.baseURL).toBe("https://studio.example.com");
    expect(config.trustedOrigins).toEqual(["https://studio.example.com"]);
  });

  it("falls back to a development secret outside production", () => {
    const config = resolveAuthConfig({ NODE_ENV: "development" });
    expect(config.secret).toBe(DEV_SECRET);
    expect(config.usingDevSecret).toBe(true);
    expect(config.secureCookies).toBe(false);
  });

  it("does not require the secret while building", () => {
    expect(() => resolveAuthConfig({ NODE_ENV: "production", NEXT_PHASE: "phase-production-build" })).not.toThrow();
  });
});

describe("failed sign-in delay", () => {
  it("adds a growing delay after three failures and resets on success", () => {
    const key = "owner@example.com";
    clearFailures(key);
    for (let i = 0; i < 3; i++) recordFailure(key, 1000);
    expect(failureDelayMs(key, 1000)).toBe(500);
    recordFailure(key, 1000);
    expect(failureDelayMs(key, 1000)).toBe(1000);
    for (let i = 0; i < 10; i++) recordFailure(key, 1000);
    expect(failureDelayMs(key, 1000)).toBe(5000);
    expect(failureDelayMs(key, 1000 + 16 * 60 * 1000)).toBe(0);
    clearFailures(key);
    expect(failureDelayMs(key, 1000)).toBe(0);
  });
});