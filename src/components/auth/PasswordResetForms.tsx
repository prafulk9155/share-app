"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { MailCheck, ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { StatefulButton, type ButtonStatus } from "@/components/ui/stateful-button";
import { api, errorMessage } from "@/lib/client/api";
import { forgotPasswordSchema, passwordSchema } from "@/lib/validation/auth";
import { Field, FormError, PasswordInput } from "./Field";

function Done({ icon: Icon, title, children }: { icon: typeof MailCheck; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-panel p-6 text-center">
      <Icon className="mx-auto mb-3 size-8 text-primary" />
      <p className="font-semibold">{title}</p>
      <div className="mt-2 text-sm text-muted-foreground">{children}</div>
    </div>
  );
}

export function ForgotPasswordForm() {
  const [status, setStatus] = useState<ButtonStatus>("idle");
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.input<typeof forgotPasswordSchema>, unknown, z.output<typeof forgotPasswordSchema>>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setStatus("loading");
    try {
      await api("/api/auth/forgot-password", { body: values });
      setStatus("success");
      setSent(true);
    } catch (err) {
      setStatus("idle");
      setFormError(errorMessage(err));
    }
  });

  if (sent) {
    return (
      <Done icon={MailCheck} title="Check your email">
        If an account exists for that address, we&apos;ve sent a link to reset your password. It expires in 30 minutes.
        <p className="mt-4">
          <Link href="/login" className="font-medium text-primary hover:underline">
            Back to sign in
          </Link>
        </p>
      </Done>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} className="space-y-5" noValidate>
      <FormError message={formError} />
      <Field id="email" label="Email" error={formState.errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" autoFocus {...register("email")} />
      </Field>
      <StatefulButton type="submit" status={status} loadingText="Sending…">
        Send reset link
      </StatefulButton>
      <p className="text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}

const resetFormSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

export function ResetPasswordForm() {
  const token = useSearchParams().get("token") ?? "";
  const [status, setStatus] = useState<ButtonStatus>("idle");
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.infer<typeof resetFormSchema>>({
    resolver: zodResolver(resetFormSchema),
    defaultValues: { password: "", confirm: "" },
  });

  const onSubmit = handleSubmit(async ({ password }) => {
    setFormError(null);
    setStatus("loading");
    try {
      await api("/api/auth/reset-password", { body: { token, password } });
      setStatus("success");
      setDone(true);
    } catch (err) {
      setStatus("idle");
      setFormError(errorMessage(err));
    }
  });

  if (!token) {
    return (
      <Done icon={ShieldCheck} title="Reset link missing">
        Open the link from your email, or{" "}
        <Link href="/forgot-password" className="font-medium text-primary hover:underline">
          request a new one
        </Link>
        .
      </Done>
    );
  }

  if (done) {
    return (
      <Done icon={ShieldCheck} title="Password updated">
        You&apos;ve been signed out everywhere for safety.
        <p className="mt-4">
          <Link href="/login" className="font-medium text-primary hover:underline">
            Sign in with your new password
          </Link>
        </p>
      </Done>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} className="space-y-5" noValidate>
      <FormError message={formError} />
      <Field id="password" label="New password" error={formState.errors.password?.message} hint="At least 8 characters with a letter and a number.">
        <PasswordInput id="password" autoComplete="new-password" autoFocus {...register("password")} />
      </Field>
      <Field id="confirm" label="Confirm password" error={formState.errors.confirm?.message}>
        <PasswordInput id="confirm" autoComplete="new-password" {...register("confirm")} />
      </Field>
      <StatefulButton type="submit" status={status} loadingText="Saving…">
        Set new password
      </StatefulButton>
    </form>
  );
}
