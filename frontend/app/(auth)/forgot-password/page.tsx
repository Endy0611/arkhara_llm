import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { AuthFormSkeleton } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { emailEnabled } from "@/lib/auth";
import { isProductionRuntime } from "@/lib/auth-config";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

/** Without SMTP, development still works (the link is printed to the server console); production cannot send. */
async function ForgotGate() {
  await connection();
  const available = (await emailEnabled().catch(() => false)) || !isProductionRuntime();
  return <ForgotPasswordForm available={available} />;
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <ForgotGate />
    </Suspense>
  );
}