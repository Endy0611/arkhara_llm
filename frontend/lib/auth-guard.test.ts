import fs from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import { run } from "@/lib/action-result";
import { requireOwner } from "@/lib/auth-guard";

const ROOT = path.resolve(import.meta.dirname, "..");

function files(dir: string, match: (name: string) => boolean): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return files(full, match);
    return match(entry.name) ? [full] : [];
  });
}

describe("run() checks the session for every server action", () => {
  it("returns UNAUTHORIZED without calling the service when signed out", async () => {
    vi.mocked(requireOwner).mockResolvedValueOnce(null);
    const call = vi.fn();
    const result = await run(call);
    expect(result).toMatchObject({ success: false, error: { code: "UNAUTHORIZED" } });
    expect(result.error?.message).toMatch(/sign in/i);
    expect(call).not.toHaveBeenCalled();
  });

  it("runs the call when signed in", async () => {
    expect(await run(async () => 1)).toEqual({ success: true, data: 1, error: null });
  });

  it("requireOwner never throws and reports signed out outside a request", async () => {
    const actual = await vi.importActual<typeof import("@/lib/auth-guard")>("@/lib/auth-guard");
    await expect(actual.requireOwner()).resolves.toBeNull();
  });
});

describe("guard coverage (meta-test)", () => {
  it("every server action file returns only through run() or invalid()", () => {
    const actionFiles = files(path.join(ROOT, "actions"), (n) => n.endsWith(".ts") && !n.endsWith(".test.ts"));
    expect(actionFiles.length).toBeGreaterThan(0);
    for (const file of actionFiles) {
      const source = fs.readFileSync(file, "utf8");
      expect(source, file).toMatch(/^"use server";/);
      expect(source, file).toMatch(/from "@\/lib\/action-result"/);
      // Each exported action must call run(): a function that never does would skip the session check.
      const actions = source.split(/\nexport async function /).slice(1);
      for (const body of actions) {
        const name = body.slice(0, body.indexOf("("));
        expect(/\brun(Admin)?\(/.test(body), `${path.basename(file)}: ${name} must call run() or runAdmin()`).toBe(true);
      }
      expect(source, file).not.toMatch(/export (const|default)/);
    }
  });

  it("every route handler outside /api/auth calls requireOwner() before doing anything", () => {
    const handlers = files(path.join(ROOT, "app", "api"), (n) => n === "route.ts").filter(
      (f) => !f.split(path.sep).join("/").includes("/app/api/auth/"),
    );
    expect(handlers.length).toBeGreaterThanOrEqual(5);
    for (const file of handlers) {
      const source = fs.readFileSync(file, "utf8");
      const exported = [...source.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\([^)]*\)[^{]*\{\n(.*)\n/g)];
      expect(exported.length, file).toBeGreaterThan(0);
      expect(source, file).not.toMatch(/export const (GET|POST|PUT|PATCH|DELETE)/);
      for (const match of exported) {
        expect(match[2].trim(), `${file} ${match[1]}`).toBe("if (!(await requireOwner())) return unauthorized();");
      }
    }
  });
});