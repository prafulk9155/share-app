"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, Loader2, Lock, LockOpen, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/chat/UserAvatar";
import { useCurrentUser } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { api, errorMessage } from "@/lib/client/api";
import { queryKeys } from "@/lib/client/query-keys";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BlockedUserDTO, CurrentUser, PrivacySettings as Privacy } from "@/types";
import { SettingRow, SettingsCard } from "./SettingsNav";

function BlockedUsers() {
  const queryClient = useQueryClient();
  const { data, isPending } = useQuery({
    queryKey: queryKeys.blocked,
    queryFn: ({ signal }) => api<{ blocked: BlockedUserDTO[] }>("/api/blocks", { signal }).then((r) => r.blocked),
  });
  const unblock = useMutation({
    mutationFn: (userId: string) => api(`/api/users/${userId}/block`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.blocked });
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations });
      toast.success("Unblocked");
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (isPending) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!data?.length) {
    return (
      <p className="flex items-center gap-2 py-5 text-sm text-muted-foreground">
        <ShieldOff className="size-4" /> You haven&apos;t blocked anyone.
      </p>
    );
  }
  return (
    <ul>
      {data.map(({ user, blockedAt }) => (
        <li key={user.id} className="flex items-center gap-3 py-3">
          <UserAvatar user={user} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{user.name}</p>
            <p className="truncate text-sm text-muted-foreground">
              @{user.username} · blocked {formatRelative(blockedAt)}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => unblock.mutate(user.id)} disabled={unblock.isPending && unblock.variables === user.id}>
            Unblock
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function PrivacySettings() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const isLocked = Boolean(user.privacy.profileLocked ?? !user.privacy.discoverable);

  const update = useMutation({
    mutationFn: (patch: Partial<Privacy>) => api<{ user: CurrentUser }>("/api/users/me/privacy", { method: "PATCH", body: patch }),
    onMutate: (patch) => {
      const previous = queryClient.getQueryData<CurrentUser>(queryKeys.me);
      if (previous) queryClient.setQueryData(queryKeys.me, { ...previous, privacy: { ...previous.privacy, ...patch } });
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
    onError: (err, _patch, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.me, context.previous);
      toast.error(errorMessage(err));
    },
  });

  return (
    <div className="space-y-6">
      <SettingsCard title="Profile Visibility">
        <SettingRow
          title="Lock Profile"
          description={
            isLocked
              ? "Your profile is locked. No new user can search for or find you. Only people you've already chatted with can still reach you."
              : "Your profile is unlocked and globally accessible. New users can search for you by username."
          }
        >
          <div className="flex items-center gap-3">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
                isLocked ? "bg-amber-500/15 text-amber-500" : "bg-emerald-500/15 text-emerald-500",
              )}
            >
              {isLocked ? <Lock className="size-3" /> : <Globe className="size-3" />}
              {isLocked ? "Locked" : "Unlocked"}
            </span>
            <Switch
              checked={isLocked}
              onCheckedChange={(locked) => update.mutate({ profileLocked: locked })}
              aria-label="Lock profile"
            />
          </div>
        </SettingRow>

        <div className="rounded-xl border border-border/60 bg-muted/30 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Quick lock / unlock</p>
              <p className="text-xs text-muted-foreground">
                {isLocked
                  ? "Unlock your profile to become globally accessible to everyone."
                  : "Lock your profile so that no new user can find you in search."}
              </p>
            </div>
            <Button
              size="sm"
              variant={isLocked ? "default" : "outline"}
              className="gap-1.5 self-start sm:self-auto"
              disabled={update.isPending}
              onClick={() => update.mutate({ profileLocked: !isLocked })}
            >
              {update.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : isLocked ? (
                <>
                  <LockOpen className="size-3.5" /> Unlock Profile
                </>
              ) : (
                <>
                  <Lock className="size-3.5" /> Lock Profile
                </>
              )}
            </Button>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard title="Who can reach you">
        <SettingRow
          title="Allow messages from everyone"
          description={
            isLocked
              ? "When your profile is locked, new users are blocked from reaching you regardless of this setting."
              : "When off, only people you already have a conversation with can message you."
          }
        >
          <Switch
            checked={user.privacy.allowMessagesFrom === "everyone"}
            disabled={isLocked}
            onCheckedChange={(v) => update.mutate({ allowMessagesFrom: v ? "everyone" : "contacts" })}
            aria-label="Allow messages from everyone"
          />
        </SettingRow>
        <SettingRow title="Show my online status" description="Others see when you're online and when you were last seen.">
          <Switch checked={user.privacy.showOnlineStatus} onCheckedChange={(v) => update.mutate({ showOnlineStatus: v })} aria-label="Show online status" />
        </SettingRow>
      </SettingsCard>
      <SettingsCard title="Blocked users">
        <BlockedUsers />
      </SettingsCard>
    </div>
  );
}
