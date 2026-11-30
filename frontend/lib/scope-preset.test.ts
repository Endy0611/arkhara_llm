import { afterEach, describe, expect, it } from "vitest";

import { readScopePreset, storeScopePreset } from "@/lib/scope-preset";

afterEach(() => window.sessionStorage.clear());

describe("scope preset", () => {
  it("round-trips the chosen documents for one conversation", () => {
    storeScopePreset("c1", { scope: "selected", ids: ["d1"] });
    expect(readScopePreset("c1")).toEqual({ scope: "selected", ids: ["d1"] });
    expect(readScopePreset("c2")).toBeNull();
  });

  it("ignores corrupt or unexpected values", () => {
    window.sessionStorage.setItem("akkhara-scope:c1", "{not json");
    expect(readScopePreset("c1")).toBeNull();
    window.sessionStorage.setItem("akkhara-scope:c1", JSON.stringify({ scope: "everything", ids: [] }));
    expect(readScopePreset("c1")).toBeNull();
    window.sessionStorage.setItem("akkhara-scope:c1", JSON.stringify({ scope: "selected", ids: ["d", 5, null] }));
    expect(readScopePreset("c1")).toEqual({ scope: "selected", ids: ["d"] });
  });
});