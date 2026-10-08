"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Laptop, Loader2, LogOut, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Field, PasswordInput } from "@/components/auth/Field";
import { useSignOut } from "@/components/layout/UserMenu";
import { Button } from "@/components/ui/button";
import { StatefulButton, type ButtonStatus } from "@/components/ui/stateful-button";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { queryKeys } from "@/lib/client/query-keys";
import { formatRelative } from "@/lib/format";
import { passwordSchema } from "@/lib/validation/auth";
import type { SessionDTO } from "@/types";
import { EncryptionSettings } from "./EncryptionSettings";
import { SettingsCard } from "./SettingsNav";

const changeSchema = z
  .object({ currentPassword: z.string().min(1, "Enter your current password"), newPassword: passwordSchema, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
type ChangeForm = z.infer<typeof changeSchema>;

function describeDevice(userAgent: string | null): { label: string; mobile: boolean } {
  if (!userAgent) return { label: "Unknown device", mobile: false };
  const mobile = /Mobi|Android|iPhone|iPad/i.test(userAgent);
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /OPR\//.test(userAgent)
      ? "Opera"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : "Browser";
  const os = /Windows/.test(userAgent)
    ? "Windows"
    : /Android/.test(userAgent)
      ? "Android"
      : /iPhone|iPad|iOS/.test(userAgent)
        ? "iOS"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "Unknown OS";
  return { label: `${browser} on ${os}`, mobile };
}

function ChangePassword() {
  const [status, setStatus] = useState<ButtonStatus>("idle");
  const { register, handleSubmit, formState, reset, setError } = useForm<ChangeForm>({
    resolver: zodResolver(changeSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirm: "" },
  });

  const onSubmit = handleSubmit(async ({ currentPassword, newPassword }) => {
    setStatus("loading");
    try {
      await api("/api/auth/password", { body: { currentPassword, newPassword } });
      setStatus("success");
      reset();
      toast.success("Password changed. Other devices were signed out.");
      setTimeout(() => setStatus("idle"), 1500);
    } catch (err) {
      setStatus("idle");
      if (err instanceof ApiError && err.code === "INVALID_CREDENTIALS") setError("currentPassword", { message: err.message });
      else toast.error(errorMessage(err));
    }
  });

  return (
    <form method="post" onSubmit={onSubmit} className="space-y-4 py-4" noValidate>
      <Field id="currentPassword" label="Current password" error={formState.errors.currentPassword?.message}>
        <PasswordInput id="currentPassword" autoComplete="current-password" {...register("currentPassword")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="newPassword" label="New password" error={formState.errors.newPassword?.message}>
          <PasswordInput id="newPassword" autoComplete="new-password" {...register("newPassword")} />
        </Field>
        <Field id="confirm" label="Confirm new password" error={formState.errors.confirm?.message}>
          <PasswordInput id="confirm" autoComplete="new-password" {...register("confirm")} />
        </Field>
      </div>
      <StatefulButton type="submit" status={status} className="w-full sm:w-auto">
        Update password
      </StatefulButton>
    </form>
  );
}

function Sessions() {
  const queryClient = useQueryClient();
  const signOut = useSignOut();
  const { data, isPending } = useQuery({
    queryKey: queryKeys.sessions,
    queryFn: ({ signal }) => api<{ sessions: SessionDTO[] }>("/api/auth/sessions", { signal }).then((r) => r.sessions),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/api/auth/sessions/${id}`, { method: "DELETE" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.sessions }),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const revokeOthers = useMutation({
    mutationFn: () => api<{ revoked: number }>("/api/auth/sessions", { method: "DELETE" }),
    onSuccess: ({ revoked }) => {
      toast.success(revoked ? `Signed out of ${revoked} other session${revoked === 1 ? "" : "s"}` : "No other sessions");
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessions });
    },
  });

  if (isPending) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="py-2">
      <ul className="divide-y divide-border">
        {data?.map((s) => {
          const device = describeDevice(s.userAgent);
          const Icon = device.mobile ? Smartphone : Laptop;
          return (
            <li key={s.id} className="flex items-center gap-3 py-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Icon className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {device.label}
                  {s.current && <span className="ml-2 rounded-full bg-success/15 px-2 py-0.5 text-xs font-medium text-success">This device</span>}
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {s.ip ?? "Unknown IP"} · active {formatRelative(s.lastUsedAt)}
                </p>
              </div>
              {s.current ? (
                <Button variant="ghost" size="sm" onClick={() => void signOut()}>
                  <LogOut /> Sign out
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={() => revoke.mutate(s.id)} disabled={revoke.isPending && revoke.variables === s.id}>
                  Revoke
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {(data?.length ?? 0) > 1 && (
        <Button variant="outline" className="my-3 text-destructive" onClick={() => revokeOthers.mutate()} disabled={revokeOthers.isPending}>
          Sign out of all other sessions
        </Button>
      )}
    </div>
  );
}

export function SecuritySettings() {
  return (
    <div className="space-y-6">
      <SettingsCard title="End-to-end encryption">
        <EncryptionSettings />
      </SettingsCard>
      <SettingsCard title="Change password">
        <ChangePassword />
      </SettingsCard>
      <SettingsCard title="Active sessions">
        <Sessions />
      </SettingsCard>
    </div>
  );
}
