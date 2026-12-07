// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (original) => ({ ...(await original<object>()), connection: async () => undefined }));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "akkhara-auth-test-"));
const BASE = "http://localhost:3000";
const PASSWORD = "correct horse battery staple";

function post(pathname: string, body: unknown, cookie?: string): Request {
  return new Request(`${BASE}/api/auth${pathname}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
}

/** Sign-up is rate limited (3 per minute): move the clock past the window before more sign-ups. */
let clock = 0;
function nextRateWindow() {
  clock = Math.max(clock, Date.now()) + 61_000;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(clock);
}

function sessionCookie(response: Response): string {
  return (response.headers.get("set-cookie") ?? "").split(";")[0];
}

describe("Better Auth integration (multi-user)", () => {
  let auth: typeof import("@/lib/auth");
  let state: typeof import("@/app/api/auth/state/route");

  beforeAll(async () => {
    vi.stubEnv("AUTH_DATA_DIR", dir);
    vi.stubEnv("AUTH_SECRET", "test-secret-".padEnd(48, "x"));
    vi.stubEnv("AUTH_URL", BASE);
    auth = await import("@/lib/auth");
    state = await import("@/app/api/auth/state/route");
  });
  afterAll(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("reports open registration and no email before the first account", async () => {
    const response = await state.GET(new Request(`${BASE}/api/auth/state`));
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ signedIn: false, registrationOpen: true, emailEnabled: false });
  });

  it("makes exactly one of two simultaneous first sign-ups the admin", async () => {
    const instance = await auth.getAuth();
    const responses = await Promise.all([
      instance.handler(post("/sign-up/email", { email: "first@example.com", password: PASSWORD, name: "First" })),
      instance.handler(post("/sign-up/email", { email: "second@example.com", password: PASSWORD, name: "Second" })),
    ]);
    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    const roles = await Promise.all(responses.map(async (r) => (await auth.sessionFromHeaders(new Headers({ cookie: sessionCookie(r) })))?.role));
    expect(roles.sort()).toEqual(["admin", "user"]);
  });

  it("never lets a client choose its role", async () => {
    const response = await (await auth.getAuth()).handler(
      post("/sign-up/email", { email: "sneaky@example.com", password: PASSWORD, name: "X", role: "admin" }),
    );
    if (response.status === 200) {
      expect((await auth.sessionFromHeaders(new Headers({ cookie: sessionCookie(response) })))?.role).toBe("user");
    } else {
      expect(response.status).toBe(400);
    }
  });

  it("closes sign-up on the server when ALLOW_REGISTRATION=false", async () => {
    nextRateWindow();
    vi.stubEnv("ALLOW_REGISTRATION", "false");
    try {
      const response = await (await auth.getAuth()).handler(
        post("/sign-up/email", { email: "late@example.com", password: PASSWORD, name: "Late" }),
      );
      expect(response.status).toBe(403);
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(await auth.registrationOpen()).toBe(false);
    } finally {
      vi.stubEnv("ALLOW_REGISTRATION", "true");
    }
  });

  it("signs in with an httpOnly SameSite=Lax 7-day cookie, and the state endpoint sees it", async () => {
    const response = await (await auth.getAuth()).handler(post("/sign-in/email", { email: "first@example.com", password: PASSWORD }));
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Max-Age=604800/);
    const session = cookie.split(";")[0];
    expect(await auth.sessionFromHeaders(new Headers({ cookie: session }))).toMatchObject({ email: "first@example.com" });
    const stateResponse = await state.GET(new Request(`${BASE}/api/auth/state`, { headers: { cookie: session } }));
    expect(await stateResponse.json()).toEqual({ signedIn: true, registrationOpen: true, emailEnabled: false });
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const instance = await auth.getAuth();
    const wrong = await instance.handler(post("/sign-in/email", { email: "first@example.com", password: "wrong password!!" }));
    const unknown = await instance.handler(post("/sign-in/email", { email: "nobody@example.com", password: PASSWORD }));
    expect(wrong.status).toBe(unknown.status);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  it("answers a reset request the same way for known and unknown emails; dev prints the link", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const instance = await auth.getAuth();
    const known = await instance.handler(post("/request-password-reset", { email: "second@example.com", redirectTo: "/reset-password" }));
    const unknown = await instance.handler(post("/request-password-reset", { email: "nobody@example.com", redirectTo: "/reset-password" }));
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(await known.json()).toEqual(await unknown.json());
    await vi.waitFor(() => expect(info).toHaveBeenCalledTimes(1));
    expect(String(info.mock.calls[0][0])).toMatch(/DEV ONLY[\s\S]*\/reset-password\//);
    expect(String(info.mock.calls[0][0])).not.toContain("second@example.com");
    info.mockRestore();
  });

  it("treats a forged cookie as signed out", async () => {
    expect(await auth.sessionFromHeaders(new Headers({ cookie: "better-auth.session_token=forged.value" }))).toBeNull();
  });

  it("upgrades a single-owner database: trigger removed, oldest account becomes admin", async () => {
    const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as unknown as {
      DatabaseSync: new (file: string) => { exec(sql: string): void; close(): void };
    };
    const db = new DatabaseSync(path.join(dir, "auth.db"));
    db.exec(`DROP TRIGGER IF EXISTS akkhara_first_admin; UPDATE "user" SET role = 'user';
CREATE TRIGGER akkhara_single_owner BEFORE INSERT ON "user" WHEN (SELECT COUNT(*) FROM "user") >= 1
BEGIN SELECT RAISE(ABORT, 'OWNER_EXISTS'); END;`);
    db.close();
    vi.resetModules();
    const fresh = await import("@/lib/auth");
    const instance = await fresh.getAuth();
    const signIn = await instance.handler(post("/sign-in/email", { email: "first@example.com", password: PASSWORD }));
    const second = await instance.handler(post("/sign-in/email", { email: "second@example.com", password: PASSWORD }));
    const roles = [
      (await fresh.sessionFromHeaders(new Headers({ cookie: sessionCookie(signIn) })))?.role,
      (await fresh.sessionFromHeaders(new Headers({ cookie: sessionCookie(second) })))?.role,
    ];
    expect(roles.filter((r) => r === "admin")).toHaveLength(1);
    nextRateWindow();
    const another = await instance.handler(post("/sign-up/email", { email: "new@example.com", password: PASSWORD, name: "New" }));
    expect(another.status).toBe(200);
    expect((await fresh.sessionFromHeaders(new Headers({ cookie: sessionCookie(another) })))?.role).toBe("user");
  });
});