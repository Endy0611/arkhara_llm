import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => cleanup());

// jsdom lacks these browser APIs used by Radix and the sidebar.
if (typeof window !== "undefined" && !window.matchMedia) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
if (typeof Element !== "undefined") Element.prototype.scrollIntoView ??= vi.fn();

// Server actions check the session in run(). Unit tests run actions outside a request, so they are signed in by
// default; tests of the guard itself use vi.importActual or mockResolvedValueOnce(null).
vi.mock("@/lib/auth-guard", () => ({
  requireOwner: vi.fn(async () => ({ userId: "owner", email: "owner@example.com", role: "admin" })),
}));

// Client components read the role from the Better Auth session; tests are the admin unless they say otherwise.
vi.mock("@/hooks/use-role", () => ({ useRole: vi.fn(() => "admin") }));