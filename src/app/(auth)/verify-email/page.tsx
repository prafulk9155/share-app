import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { VerifyEmail } from "@/components/auth/VerifyEmail";

export const metadata: Metadata = { title: "Verify email" };

export default function VerifyEmailPage() {
  return (
    <AuthShell title="Verify your email" description="Confirming your address lets you publish posts on Pulse.">
      <Suspense>
        <VerifyEmail />
      </Suspense>
    </AuthShell>
  );
}
