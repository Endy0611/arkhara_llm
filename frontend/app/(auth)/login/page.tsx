import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { AuthFormSkeleton } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { registrationOpen } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

async function LoginGate() {
  await connection();
  return <LoginForm registrationOpen={await registrationOpen().catch(() => false)} />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <LoginGate />
    </Suspense>
  );
}