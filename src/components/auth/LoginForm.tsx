"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Input } from "@/components/ui/input";
import { StatefulButton, type ButtonStatus } from "@/components/ui/stateful-button";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { loginSchema, type LoginInput } from "@/lib/validation/auth";
import type { CurrentUser } from "@/types";
import { Field, FormError, PasswordInput } from "./Field";

/** Only same-site relative paths are allowed as post-login destinations. */
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/chat";
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<ButtonStatus>("idle");
  const [formError, setFormError] = useState<string | null>(
    searchParams.get("session") === "expired" ? "Your session has ended. Please sign in again." : null,
  );
  const { register, handleSubmit, formState } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setStatus("loading");
    try {
      await api<{ user: CurrentUser }>("/api/auth/login", { body: values });
      setStatus("success");
      router.replace(safeNext(searchParams.get("next")));
      router.refresh();
    } catch (err) {
      setStatus("idle");
      setFormError(
        err instanceof ApiError && err.code === "ACCOUNT_LOCKED"
          ? `${err.message} Try again in ${Math.ceil(((err.details as { retryAfterSeconds?: number })?.retryAfterSeconds ?? 900) / 60)} minutes.`
          : errorMessage(err),
      );
    }
  });

  return (
    <form method="post" onSubmit={onSubmit} className="space-y-5" noValidate>
      <FormError message={formError} />
      <Field id="identifier" label="Username or email" error={formState.errors.identifier?.message}>
        <Input
          id="identifier"
          autoComplete="username"
          placeholder="@praful or you@example.com"
          autoFocus
          aria-invalid={Boolean(formState.errors.identifier)}
          {...register("identifier")}
        />
      </Field>
      <Field
        id="password"
        label="Password"
        error={formState.errors.password?.message}
        hint={
          <Link href="/forgot-password" className="font-medium text-primary hover:underline">
            Forgot password?
          </Link>
        }
      >
        <PasswordInput id="password" autoComplete="current-password" placeholder="••••••••" aria-invalid={Boolean(formState.errors.password)} {...register("password")} />
      </Field>
      <StatefulButton type="submit" status={status} loadingText="Signing in…">
        Sign in
      </StatefulButton>
      <p className="text-center text-sm text-muted-foreground">
        New to Pulse?{" "}
        <Link href="/register" className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}
