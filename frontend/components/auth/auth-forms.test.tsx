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
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
    useSession: () => ({ data: { user: { email: "owner@example.com" } } }),
  },
}));

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { LoginForm } from "@/components/auth/login-form";
import { RegisterForm } from "@/components/auth/register-form";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { AccountCard } from "@/components/settings/account-card";
import { SettingsView } from "@/components/settings/settings-view";
import { useRole } from "@/hooks/use-role";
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

  it("links to Forgot password, and to Create one only while registration is open", () => {
    const { unmount } = renderWithProviders(<LoginForm registrationOpen />);
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/forgot-password");
    expect(screen.getByRole("link", { name: "Create one" })).toHaveAttribute("href", "/register");
    unmount();
    renderWithProviders(<LoginForm registrationOpen={false} />);
    expect(screen.queryByRole("link", { name: "Create one" })).toBeNull();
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

describe("RegisterForm", () => {
  beforeEach(() => vi.clearAllMocks());

  async function fill(confirm = GOOD) {
    await userEvent.type(screen.getByLabelText("Name"), "Dara");
    await userEvent.type(screen.getByLabelText("Email"), "dara@example.com");
    await userEvent.type(screen.getByLabelText("Password"), GOOD);
    await userEvent.type(screen.getByLabelText("Confirm password"), confirm);
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
  }

  it("validates length and confirmation before calling the server", async () => {
    renderWithProviders(<RegisterForm />);
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "new-password");
    await fill("something else");
    expect(await screen.findByRole("alert")).toHaveTextContent("The passwords do not match.");
    expect(authClient.signUp.email).not.toHaveBeenCalled();
  });

  it("creates the account and opens the dashboard", async () => {
    vi.mocked(authClient.signUp.email).mockResolvedValue({ data: { token: "t", user: {} }, error: null } as never);
    renderWithProviders(<RegisterForm />);
    await fill();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/dashboard"));
    expect(authClient.signUp.email).toHaveBeenCalledWith({ name: "Dara", email: "dara@example.com", password: GOOD });
  });

  it("explains when registration is closed", async () => {
    vi.mocked(authClient.signUp.email).mockResolvedValue({ data: null, error: { status: 403 } } as never);
    renderWithProviders(<RegisterForm />);
    await fill();
    expect(await screen.findByRole("alert")).toHaveTextContent("Registration is closed on this server");
  });
});

describe("ForgotPasswordForm", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ["success", () => Promise.resolve({ data: { status: true }, error: null })],
    ["failure", () => Promise.reject(new Error("network"))],
  ])("shows the same neutral message on %s", async (_name, answer) => {
    vi.mocked(authClient.requestPasswordReset).mockImplementation(answer as never);
    renderWithProviders(<ForgotPasswordForm available />);
    await userEvent.type(screen.getByLabelText("Email"), "anyone@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("status")).toHaveTextContent("If an account exists for that email, we sent a link");
    expect(authClient.requestPasswordReset).toHaveBeenCalledWith({ email: "anyone@example.com", redirectTo: "/reset-password" });
  });

  it("says so when the server cannot send email", () => {
    renderWithProviders(<ForgotPasswordForm available={false} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Password reset by email is not configured on this server. Ask the administrator.");
    expect(screen.queryByRole("button", { name: "Send reset link" })).toBeNull();
  });
});

describe("ResetPasswordForm", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sets the new password with the token from the link", async () => {
    vi.mocked(authClient.resetPassword).mockResolvedValue({ data: { status: true }, error: null } as never);
    search = new URLSearchParams({ token: "abc" });
    renderWithProviders(<ResetPasswordForm />);
    await userEvent.type(screen.getByLabelText("New password"), GOOD);
    await userEvent.type(screen.getByLabelText("Confirm new password"), GOOD);
    await userEvent.click(screen.getByRole("button", { name: "Set new password" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Your password was changed");
    expect(authClient.resetPassword).toHaveBeenCalledWith({ newPassword: GOOD, token: "abc" });
  });

  it("explains an invalid or expired link", () => {
    search = new URLSearchParams({ error: "INVALID_TOKEN" });
    renderWithProviders(<ResetPasswordForm />);
    expect(screen.getByRole("alert")).toHaveTextContent("invalid or has expired");
    expect(screen.getByRole("button", { name: "Set new password" })).toBeDisabled();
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
describe("SettingsView for a normal user", () => {
  it("shows only the Account section: no system settings, no backup", () => {
    vi.mocked(useRole).mockReturnValue("user");
    renderWithProviders(<SettingsView />);
    expect(screen.getByText("Signed in as owner@example.com.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save settings" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Download backup|Backup/i })).toBeNull();
    vi.mocked(useRole).mockReturnValue("admin");
  });
});