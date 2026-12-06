import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = { replace: vi.fn(), refresh: vi.fn() };
let search = new URLSearchParams();
vi.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => search }));
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    signIn: { email: vi.fn() },
    signUp: { email: vi.fn() },
    changePassword: vi.fn(),
    useSession: () => ({ data: { user: { email: "owner@example.com" } } }),
  },
}));

import { LoginForm } from "@/components/auth/login-form";
import { SetupForm } from "@/components/auth/setup-form";
import { AccountCard } from "@/components/settings/account-card";
import { authClient } from "@/lib/auth-client";
import { renderWithProviders } from "@/test/utils";

const GOOD = "correct horse battery";

describe("LoginForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    search = new URLSearchParams();
  });

  it("has labelled fields with the right autocomplete", () => {
    renderWithProviders(<LoginForm />);
    expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "username");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
  });

  it("shows one generic message on failure", async () => {
    vi.mocked(authClient.signIn.email).mockResolvedValue({ data: null, error: { status: 401, message: "Invalid email or password" } } as never);
    renderWithProviders(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email"), "owner@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sign-in failed. Check your email and password");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("goes to a safe next page after signing in, never to another site", async () => {
    vi.mocked(authClient.signIn.email).mockResolvedValue({ data: {}, error: null } as never);
    search = new URLSearchParams({ next: "//evil.com" });
    renderWithProviders(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email"), "owner@example.com");
    await userEvent.type(screen.getByLabelText("Password"), GOOD);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/dashboard"));
  });
});

describe("SetupForm", () => {
  beforeEach(() => vi.clearAllMocks());

  it("validates length and confirmation before calling the server", async () => {
    renderWithProviders(<SetupForm />);
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "new-password");
    await userEvent.type(screen.getByLabelText("Email"), "owner@example.com");
    await userEvent.type(screen.getByLabelText("Password"), GOOD);
    await userEvent.type(screen.getByLabelText("Confirm password"), "something else");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The passwords do not match.");
    expect(authClient.signUp.email).not.toHaveBeenCalled();
  });

  it("explains when sign-up is closed", async () => {
    vi.mocked(authClient.signUp.email).mockResolvedValue({ data: null, error: { status: 403 } } as never);
    renderWithProviders(<SetupForm />);
    await userEvent.type(screen.getByLabelText("Email"), "owner@example.com");
    await userEvent.type(screen.getByLabelText("Password"), GOOD);
    await userEvent.type(screen.getByLabelText("Confirm password"), GOOD);
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("An owner account already exists");
  });
});

describe("AccountCard", () => {
  it("shows the email and reports a failed password change", async () => {
    vi.mocked(authClient.changePassword).mockResolvedValue({ data: null, error: { status: 400 } } as never);
    renderWithProviders(<AccountCard />);
    expect(screen.getByText("Signed in as owner@example.com.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Current password"), "old password 123");
    await userEvent.type(screen.getByLabelText("New password"), GOOD);
    await userEvent.type(screen.getByLabelText("Confirm new password"), GOOD);
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Password not changed");
    expect(authClient.changePassword).toHaveBeenCalledWith({
      currentPassword: "old password 123",
      newPassword: GOOD,
      revokeOtherSessions: true,
    });
  });
});