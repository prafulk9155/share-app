"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, CheckCheck, Loader2 } from "lucide-react";
import { UserAvatar } from "@/components/chat/UserAvatar";
import { useCurrentUser } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usePreviewText } from "@/hooks/useE2EE";
import { api } from "@/lib/client/api";
import { queryKeys } from "@/lib/client/query-keys";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { NotificationDTO, Paginated } from "@/types";

type NotificationsResponse = Paginated<NotificationDTO> & { unreadCount: number };

function NotificationPreview({ notification }: { notification: NotificationDTO }) {
  const me = useCurrentUser();
  const text = usePreviewText(
    notification.e2ee,
    { conversationId: notification.conversationId, senderId: notification.actor.id },
    { meId: me.id, peerId: notification.actor.id },
    notification.preview,
  );
  return <span className="block truncate text-sm text-muted-foreground">{text}</span>;
}

export function NotificationBell() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, isPending } = useQuery({
    queryKey: queryKeys.notifications,
    queryFn: ({ signal }) => api<NotificationsResponse>("/api/notifications", { signal }),
    staleTime: 60_000,
  });

  const markAll = useMutation({
    mutationFn: () => api("/api/notifications/read", { method: "POST" }),
    onMutate: () =>
      queryClient.setQueryData<NotificationsResponse>(queryKeys.notifications, (d) =>
        d ? { ...d, unreadCount: 0, items: d.items.map((n) => ({ ...n, read: true })) } : d,
      ),
  });

  const unread = data?.unreadCount ?? 0;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          <Bell className="size-5" />
          {unread > 0 && (
            <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="font-semibold">Notifications</p>
          {unread > 0 && (
            <Button variant="ghost" size="sm" onClick={() => markAll.mutate()}>
              <CheckCheck /> Mark all read
            </Button>
          )}
        </div>
        <div className="thin-scrollbar max-h-96 overflow-y-auto p-1">
          {isPending ? (
            <div className="flex justify-center py-8">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : !data?.items.length ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <BellOff className="mx-auto mb-2 size-5" />
              You&apos;re all caught up
            </div>
          ) : (
            data.items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => router.push(`/chat/${n.conversationId}`)}
                className={cn("flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-accent", !n.read && "bg-primary-soft/60")}
              >
                <UserAvatar user={n.actor} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm">
                    <span className="font-semibold">{n.actor.name}</span>{" "}
                    <span className="text-muted-foreground">
                      {n.type === "request"
                        ? "wants to chat with you"
                        : n.type === "request_accepted"
                          ? "accepted your chat request"
                          : n.count > 1
                            ? `sent you ${n.count} messages`
                            : "sent you a message"}
                    </span>
                  </span>
                  {n.type === "message" && <NotificationPreview notification={n} />}
                  <span className="text-xs text-muted-foreground">{formatRelative(n.updatedAt)}</span>
                </span>
                {!n.read && <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
