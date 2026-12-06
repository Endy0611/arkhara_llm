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

describe("Better Auth integration (single owner)", () => {
  let auth: typeof import("@/lib/auth");
  let state: typeof import("@/app/api/auth/state/route");

  beforeAll(async () => {
    vi.stubEnv("AUTH_DATA_DIR", dir);
    vi.stubEnv("AUTH_SECRET", "test-secret-".padEnd(48, "x"));
    vi.stubEnv("AUTH_URL", BASE);
    auth = await import("@/lib/auth");
    state = await import("@/app/api/auth/state/route");
  });
  afterAll(() => vi.unstubAllEnvs());

  it("reports no owner before setup", async () => {
    const response = await state.GET(new Request(`${BASE}/api/auth/state`));
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ownerExists: false, signedIn: false });
  });

  it("lets exactly one of two simultaneous setups create the owner", async () => {
    const instance = await auth.getAuth();
    const [a, b] = await Promise.all([
      instance.handler(post("/sign-up/email", { email: "owner@example.com", password: PASSWORD, name: "Owner" })),
      instance.handler(post("/sign-up/email", { email: "second@example.com", password: PASSWORD, name: "Owner" })),
    ]);
    expect([a.status, b.status].filter((s) => s === 200)).toHaveLength(1);
    expect(await auth.ownerExists()).toBe(true);
  });

  it("closes the sign-up endpoint on the server once an owner exists", async () => {
    const response = await (await auth.getAuth()).handler(
      post("/sign-up/email", { email: "intruder@example.com", password: PASSWORD, name: "X" }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("signs in with an httpOnly SameSite=Lax 7-day cookie, and the state endpoint sees it", async () => {
    const instance = await auth.getAuth();
    const owner = (await auth.ownerExists()) ? ["owner@example.com", "second@example.com"] : [];
    let cookie = "";
    for (const email of owner) {
      const response = await instance.handler(post("/sign-in/email", { email, password: PASSWORD }));
      if (response.status === 200) cookie = response.headers.get("set-cookie") ?? "";
    }
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Max-Age=604800/);
    const session = cookie.split(";")[0];
    expect(await auth.sessionFromHeaders(new Headers({ cookie: session }))).not.toBeNull();
    const response = await state.GET(new Request(`${BASE}/api/auth/state`, { headers: { cookie: session } }));
    expect(await response.json()).toEqual({ ownerExists: true, signedIn: true });
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const instance = await auth.getAuth();
    const wrong = await instance.handler(post("/sign-in/email", { email: "owner@example.com", password: "wrong password!!" }));
    const unknown = await instance.handler(post("/sign-in/email", { email: "nobody@example.com", password: PASSWORD }));
    expect(wrong.status).toBe(unknown.status);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  it("treats a forged cookie as signed out", async () => {
    expect(await auth.sessionFromHeaders(new Headers({ cookie: "better-auth.session_token=forged.value" }))).toBeNull();
  });
});