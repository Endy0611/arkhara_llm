import type { Metadata } from "next";

import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = { title: "Create account", robots: { index: false } };

/** proxy.ts sends visitors to /login while registration is closed; sign-up itself is also refused in lib/auth.ts. */
export default function RegisterPage() {
  return <RegisterForm />;
}