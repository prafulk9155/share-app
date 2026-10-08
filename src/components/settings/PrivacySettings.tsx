"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/chat/UserAvatar";
import { useCurrentUser } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { api, errorMessage } from "@/lib/client/api";
import { queryKeys } from "@/lib/client/query-keys";
import { formatRelative } from "@/lib/format";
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
  const update = useMutation({
    mutationFn: (patch: Partial<Privacy>) => api<{ user: CurrentUser }>("/api/users/me/privacy", { method: "PATCH", body: patch }),
    onMutate: (patch) => {
      const previous = queryClient.getQueryData<CurrentUser>(queryKeys.me);
      if (previous) queryClient.setQueryData(queryKeys.me, { ...previous, privacy: { ...previous.privacy, ...patch } });
      return { previous };
    },
    onSuccess: ({ user: updated }) => {
      queryClient.setQueryData(queryKeys.me, updated);
      toast.success("Privacy settings saved");
    },
    onError: (err, _patch, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.me, context.previous);
      toast.error(errorMessage(err));
    },
  });

  return (
    <div className="space-y-6">
      <SettingsCard title="Who can reach you">
        <SettingRow title="Let people find me by username" description="When off, you won't appear in search. People you've already chatted with can still reach you.">
          <Switch checked={user.privacy.discoverable} onCheckedChange={(v) => update.mutate({ discoverable: v })} aria-label="Discoverable by username" />
        </SettingRow>
        <SettingRow title="Allow messages from everyone" description="When off, only people you already have a conversation with can message you.">
          <Switch
            checked={user.privacy.allowMessagesFrom === "everyone"}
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
