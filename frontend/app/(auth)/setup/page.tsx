import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { AuthFormSkeleton } from "@/components/auth/auth-shell";
import { SetupForm } from "@/components/auth/setup-form";
import { ownerExists } from "@/lib/auth";

export const metadata: Metadata = { title: "Set up", robots: { index: false } };

/** Checked on the server for every request (proxy.ts redirects first); sign-up itself is closed in lib/auth.ts. */
async function SetupGate() {
  await connection();
  if (await ownerExists()) notFound();
  return <SetupForm />;
}

export default function SetupPage() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <SetupGate />
    </Suspense>
  );
}