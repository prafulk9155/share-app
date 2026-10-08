"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Camera, Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { StatefulButton, type ButtonStatus } from "@/components/ui/stateful-button";
import { useDebounce } from "@/hooks/useDebounce";
import { api, ApiError, errorMessage, uploadWithProgress } from "@/lib/client/api";
import { registerSchema, type RegisterInput } from "@/lib/validation/auth";
import { normalizeUsername, validateUsername } from "@/lib/validation/username";
import { cn } from "@/lib/utils";
import type { CurrentUser } from "@/types";
import { Field, FormError, PasswordInput } from "./Field";

type FormValues = { name: string; username: string; email: string; password: string };

function UsernameAvailability({ value }: { value: string }) {
  const normalized = normalizeUsername(value);
  const debounced = useDebounce(normalized, 350);
  const valid = validateUsername(debounced) === null;
  const { data, isFetching } = useQuery({
    queryKey: ["username-available", debounced],
    queryFn: ({ signal }) =>
      api<{ available: boolean; reason: string | null }>(`/api/auth/username-available?username=${encodeURIComponent(debounced)}`, { signal }),
    enabled: valid,
    staleTime: 30_000,
  });
  if (!normalized) return <span>3–30 characters: letters, numbers and underscores.</span>;
  if (!valid || debounced !== normalized) return <span>Your profile will be @{normalized}</span>;
  if (isFetching) {
    return (
      <span className="inline-flex items-center gap-1">
        <Loader2 className="size-3 animate-spin" /> Checking availability…
      </span>
    );
  }
  if (!data) return null;
  return data.available ? (
    <span className="inline-flex items-center gap-1 text-success">
      <Check className="size-3.5" /> @{normalized} is available
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-destructive">
      <X className="size-3.5" /> {data.reason}
    </span>
  );
}

export function RegisterForm() {
  const router = useRouter();
  const [status, setStatus] = useState<ButtonStatus>("idle");
  const [formError, setFormError] = useState<string | null>(null);
  const [avatar, setAvatar] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const { register, handleSubmit, formState, setError, control } = useForm<FormValues, unknown, RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", username: "", email: "", password: "" },
  });
  const username = useWatch({ control, name: "username" });

  useEffect(() => () => void (avatarPreview && URL.revokeObjectURL(avatarPreview)), [avatarPreview]);

  const pickAvatar = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Choose an image file");
    if (file.size > 8 * 1024 * 1024) return toast.error("Avatar must be under 8 MB");
    setAvatar(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setStatus("loading");
    try {
      await api<{ user: CurrentUser }>("/api/auth/register", { body: values });
      if (avatar) {
        const form = new FormData();
        form.append("file", avatar, avatar.name);
        await uploadWithProgress("/api/users/me/avatar", form).catch(() =>
          toast.warning("Your account is ready, but the avatar couldn't be uploaded. You can add it from your profile."),
        );
      }
      setStatus("success");
      router.replace("/chat");
      router.refresh();
    } catch (err) {
      setStatus("idle");
      if (err instanceof ApiError && err.code === "USERNAME_TAKEN") setError("username", { message: err.message });
      else if (err instanceof ApiError && err.code === "EMAIL_TAKEN") setError("email", { message: err.message });
      else if (err instanceof ApiError && err.status === 422) {
        for (const [field, messages] of Object.entries(err.fieldErrors)) {
          if (messages?.[0]) setError(field as keyof FormValues, { message: messages[0] });
        }
      } else setFormError(errorMessage(err));
    }
  });

  return (
    <form method="post" onSubmit={onSubmit} className="space-y-5" noValidate>
      <FormError message={formError} />

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className={cn(
            "group relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-border bg-muted transition hover:border-primary",
            avatarPreview && "border-solid",
          )}
          aria-label="Choose avatar"
        >
          {avatarPreview ? (
            // eslint-disable-next-line @next/next/no-img-element -- local preview
            <img src={avatarPreview} alt="" className="size-full object-cover" />
          ) : (
            <Camera className="size-5 text-muted-foreground group-hover:text-primary" />
          )}
        </button>
        <div className="text-sm">
          <p className="font-medium">Profile photo</p>
          <p className="text-muted-foreground">Optional · JPG, PNG, GIF or WebP</p>
          {avatar && (
            <button type="button" className="text-xs text-destructive hover:underline" onClick={() => (setAvatar(null), setAvatarPreview(null))}>
              Remove
            </button>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/avif" hidden onChange={(e) => pickAvatar(e.target.files?.[0])} />
      </div>

      <Field id="name" label="Display name" error={formState.errors.name?.message}>
        <Input id="name" autoComplete="name" placeholder="Praful Kumar" autoFocus aria-invalid={Boolean(formState.errors.name)} {...register("name")} />
      </Field>
      <Field id="username" label="Username" error={formState.errors.username?.message} hint={<UsernameAvailability value={username} />}>
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3.5 z-10 -translate-y-1/2 text-sm text-neutral-400">@</span>
          <Input
            id="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="prafulk"
            className="pl-7"
            aria-invalid={Boolean(formState.errors.username)}
            {...register("username")}
          />
        </div>
      </Field>
      <Field id="email" label="Email" error={formState.errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={Boolean(formState.errors.email)} {...register("email")} />
      </Field>
      <Field id="password" label="Password" error={formState.errors.password?.message} hint="At least 8 characters with a letter and a number.">
        <PasswordInput id="password" autoComplete="new-password" placeholder="••••••••" aria-invalid={Boolean(formState.errors.password)} {...register("password")} />
      </Field>

      <StatefulButton type="submit" status={status} loadingText="Creating account…">
        Create account
      </StatefulButton>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
