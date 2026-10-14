"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AtSign, BadgeCheck, CalendarDays, Camera, Globe, Loader2, Lock, LockOpen, Mail, Trash2 } from "lucide-react";
import { VerifyEmailBanner } from "@/components/feed/VerifyEmailBanner";
import { toast } from "sonner";
import { UserAvatar } from "@/components/chat/UserAvatar";
import { Field } from "@/components/auth/Field";
import { useCurrentUser } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { CardSpotlight } from "@/components/ui/card-spotlight";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FileUpload } from "@/components/ui/file-upload";
import { Input } from "@/components/ui/input";
import { StatefulButton, type ButtonStatus } from "@/components/ui/stateful-button";
import { Textarea } from "@/components/ui/textarea";
import { api, errorMessage, uploadWithProgress } from "@/lib/client/api";
import { queryKeys } from "@/lib/client/query-keys";
import { BIO_MAX_LENGTH } from "@/lib/constants";
import { formatJoined } from "@/lib/format";
import { cn } from "@/lib/utils";
import { nameSchema } from "@/lib/validation/auth";
import type { CurrentUser } from "@/types";

const profileFormSchema = z.object({ name: nameSchema, bio: z.string().trim().max(BIO_MAX_LENGTH) });
type ProfileForm = z.infer<typeof profileFormSchema>;

function AvatarDialog({ open, onOpenChange: setOpen }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const onOpenChange = (next: boolean) => {
    if (!next) {
      setFile(null);
      setPreview(null);
      setProgress(null);
    }
    setOpen(next);
  };

  const save = async () => {
    if (!file) return;
    const form = new FormData();
    form.append("file", file, file.name);
    try {
      setProgress(0);
      const { user: updated } = await uploadWithProgress<{ user: CurrentUser }>("/api/users/me/avatar", form, setProgress);
      queryClient.setQueryData(queryKeys.me, updated);
      toast.success("Profile photo updated");
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err, "Upload failed"));
      setProgress(null);
    }
  };

  const remove = useMutation({
    mutationFn: () => api<{ user: CurrentUser }>("/api/users/me/avatar", { method: "DELETE" }),
    onSuccess: ({ user: updated }) => {
      queryClient.setQueryData(queryKeys.me, updated);
      toast.success("Profile photo removed");
      onOpenChange(false);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Profile photo</DialogTitle>
          <DialogDescription>JPG, PNG, GIF, WebP or AVIF up to 8 MB. We&apos;ll crop it to a square.</DialogDescription>
        </DialogHeader>
        {preview ? (
          <div className="flex flex-col items-center gap-3 py-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
            <img src={preview} alt="New profile photo" className="size-40 rounded-full object-cover ring-4 ring-primary-soft" />
            <Button variant="ghost" size="sm" onClick={() => (setFile(null), setPreview(null))} disabled={progress !== null}>
              Choose another
            </Button>
            {progress !== null && (
              <div className="h-1.5 w-48 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
            )}
          </div>
        ) : (
          <FileUpload
            accept={{ "image/*": [".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif"] }}
            maxSize={8 * 1024 * 1024}
            title="Upload a photo"
            description="Drag and drop an image, or click to browse"
            onReject={(message) => toast.error(message)}
            onChange={(files) => {
              const picked = files[0];
              if (!picked) return;
              setFile(picked);
              setPreview(URL.createObjectURL(picked));
            }}
          />
        )}
        <DialogFooter className="sm:justify-between">
          {user.avatarUrl ? (
            <Button variant="ghost" className="text-destructive" onClick={() => remove.mutate()} disabled={remove.isPending || progress !== null}>
              <Trash2 /> Remove photo
            </Button>
          ) : (
            <span />
          )}
          <Button onClick={save} disabled={!file || progress !== null}>
            {progress !== null && <Loader2 className="animate-spin" />} Save photo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ProfileSettings() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [status, setStatus] = useState<ButtonStatus>("idle");
  const isLocked = Boolean(user.privacy.profileLocked ?? !user.privacy.discoverable);

  const toggleLock = useMutation({
    mutationFn: (locked: boolean) =>
      api<{ user: CurrentUser }>("/api/users/me/privacy", {
        method: "PATCH",
        body: { profileLocked: locked },
      }),
    onMutate: (locked) => {
      const previous = queryClient.getQueryData<CurrentUser>(queryKeys.me);
      if (previous) {
        queryClient.setQueryData(queryKeys.me, {
          ...previous,
          privacy: { ...previous.privacy, profileLocked: locked, discoverable: !locked },
        });
      }
      return { previous };
    },
    onSuccess: ({ user: updated }) => {
      queryClient.setQueryData(queryKeys.me, updated);
      toast.success(
        updated.privacy.profileLocked
          ? "Profile locked: new users cannot search for or find you"
          : "Profile unlocked: your profile is now globally accessible",
      );
    },
    onError: (err, _locked, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.me, context.previous);
      toast.error(errorMessage(err, "Failed to update profile lock"));
    },
  });

  const { register, handleSubmit, formState, reset, control } = useForm<ProfileForm>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: { name: user.name, bio: user.bio ?? "" },
  });
  const bio = useWatch({ control, name: "bio" }) ?? "";

  const onSubmit = handleSubmit(async (values) => {
    setStatus("loading");
    try {
      const { user: updated } = await api<{ user: CurrentUser }>("/api/users/me", { method: "PATCH", body: values });
      queryClient.setQueryData(queryKeys.me, updated);
      reset({ name: updated.name, bio: updated.bio ?? "" });
      setStatus("success");
      toast.success("Profile saved");
      setTimeout(() => setStatus("idle"), 1500);
    } catch (err) {
      setStatus("idle");
      toast.error(errorMessage(err));
    }
  });

  return (
    <div className="space-y-6">
      <CardSpotlight className="p-6 sm:p-8">
        <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
          <button type="button" onClick={() => setAvatarOpen(true)} className="group relative rounded-full" aria-label="Change profile photo">
            <UserAvatar user={user} size="xl" />
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
              <Camera className="size-6" />
            </span>
          </button>
          <div className="min-w-0 flex-1 space-y-1.5">
            <h2 className="truncate text-2xl font-semibold tracking-tight">{user.name}</h2>
            <p className="flex items-center justify-center gap-1.5 text-muted-foreground sm:justify-start">
              <AtSign className="size-4" /> {user.username}
            </p>
            <p className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground sm:justify-start">
              <Mail className="size-4" /> {user.email}
              {user.emailVerified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-xs font-medium text-success">
                  <BadgeCheck className="size-3.5" /> Verified
                </span>
              ) : (
                <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning">Not verified</span>
              )}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 sm:justify-start">
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <CalendarDays className="size-4" /> Joined {formatJoined(user.joinedAt)}
              </p>
              {isLocked ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-500">
                  <Lock className="size-3" /> Profile Locked
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-500">
                  <Globe className="size-3" /> Globally Accessible
                </span>
              )}
            </div>
          </div>
          <Button variant="outline" onClick={() => setAvatarOpen(true)}>
            <Camera /> Change photo
          </Button>
        </div>
      </CardSpotlight>

      <div className="rounded-2xl border border-border bg-panel p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  "flex size-9 items-center justify-center rounded-xl",
                  isLocked ? "bg-amber-500/15 text-amber-500" : "bg-emerald-500/15 text-emerald-500",
                )}
              >
                {isLocked ? <Lock className="size-4" /> : <Globe className="size-4" />}
              </div>
              <div>
                <h3 className="font-semibold">{isLocked ? "Profile is Locked" : "Profile is Unlocked"}</h3>
                <p className="text-xs text-muted-foreground">
                  {isLocked ? "Hidden from new user search" : "Globally accessible in search"}
                </p>
              </div>
            </div>
            <p className="pt-2 text-sm text-muted-foreground">
              {isLocked
                ? "Your profile is locked. No new user can search for or find you. Only people you already have an existing conversation with can reach you."
                : "Your profile is unlocked and globally accessible. Any user can search for your username and start a conversation with you."}
            </p>
          </div>
          <Button
            type="button"
            variant={isLocked ? "default" : "outline"}
            className="shrink-0 gap-2"
            disabled={toggleLock.isPending}
            onClick={() => toggleLock.mutate(!isLocked)}
          >
            {toggleLock.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : isLocked ? (
              <>
                <LockOpen className="size-4" /> Unlock Profile
              </>
            ) : (
              <>
                <Lock className="size-4" /> Lock Profile
              </>
            )}
          </Button>
        </div>
      </div>

      <VerifyEmailBanner reason="to post on the Feed" />

      <form onSubmit={onSubmit} className="space-y-5 rounded-2xl border border-border bg-panel p-6">
        <Field id="name" label="Display name" error={formState.errors.name?.message}>
          <Input id="name" {...register("name")} />
        </Field>
        <Field id="username" label="Username" hint="Usernames are permanent and globally unique.">
          <Input id="username" value={`@${user.username}`} disabled readOnly />
        </Field>
        <Field id="bio" label="Bio" error={formState.errors.bio?.message} hint={`${bio.length}/${BIO_MAX_LENGTH}`}>
          <Textarea id="bio" rows={3} maxLength={BIO_MAX_LENGTH} placeholder="A few words about you" {...register("bio")} />
        </Field>
        <StatefulButton type="submit" status={status} disabled={!formState.isDirty} className="w-full sm:w-auto">
          Save changes
        </StatefulButton>
      </form>

      <AvatarDialog open={avatarOpen} onOpenChange={setAvatarOpen} />
    </div>
  );
}
