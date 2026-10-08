"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { UserAvatar } from "@/components/chat/UserAvatar";
import { useCurrentUser } from "@/components/providers/session-provider";
import { UNAUTHORIZED_EVENT } from "@/lib/client/api";
import { isViewing, markConversationRead } from "@/lib/client/active-conversation";
import { findConversation, maxStatus, patchConversation, updateMessages, upsertConversation, upsertMessage } from "@/lib/client/cache";
import { showDesktopNotification } from "@/lib/client/notify";
import { clearE2EECaches, openPreview } from "@/lib/e2ee/client";
import { e2eeStore, forgetDevice, initE2EE } from "@/lib/e2ee/keystore";
import { queryKeys } from "@/lib/client/query-keys";
import { seedPresence, setPresence, setTyping } from "@/lib/client/stores";
import type { ServerToClientEvents } from "@/types/socket";
import { useSocket } from "./useSocket";

/**
 * Bridges socket events into the TanStack Query cache and ephemeral stores.
 * Mounted once for the signed-in app; every live update flows through here.
 */
export function useRealtimeSync() {
  const { socket } = useSocket();
  const queryClient = useQueryClient();
  const me = useCurrentUser();
  const router = useRouter();

  useEffect(() => {
    const pendingDelivered = new Set<string>();
    let deliveredTimer: ReturnType<typeof setTimeout> | null = null;
    const ackDelivered = (id: string) => {
      pendingDelivered.add(id);
      deliveredTimer ??= setTimeout(() => {
        deliveredTimer = null;
        const messageIds = [...pendingDelivered];
        pendingDelivered.clear();
        if (messageIds.length) socket.emit("message:delivered", { messageIds });
      }, 150);
    };

    const invalidateMedia = (conversationId: string) => {
      void queryClient.invalidateQueries({ queryKey: ["media", conversationId] });
    };

    const handlers: Partial<ServerToClientEvents> = {
      "message:new": ({ message }) => {
        upsertMessage(queryClient, message);
        if (message.attachments.length) invalidateMedia(message.conversationId);
        if (message.senderId === me.id) return;
        setTyping(message.conversationId, message.senderId, false);
        ackDelivered(message.id);
        if (isViewing(message.conversationId)) markConversationRead(queryClient, message.conversationId);
      },

      "message:updated": ({ message }) => upsertMessage(queryClient, message),

      "message:deleted": ({ conversationId, messageId, deletedAt }) => {
        updateMessages(queryClient, conversationId, (m) => {
          if (m.id === messageId) return { ...m, deletedAt, content: "", attachments: [], replyTo: null };
          if (m.replyTo?.messageId === messageId) return { ...m, replyTo: { ...m.replyTo, content: "", deleted: true } };
          return m;
        });
        invalidateMedia(conversationId);
      },

      "message:delivered": ({ conversationId, messageIds, deliveredAt }) => {
        const ids = new Set(messageIds);
        updateMessages(queryClient, conversationId, (m) =>
          ids.has(m.id) && m.status !== "read" ? { ...m, status: maxStatus(m.status, "delivered"), deliveredAt } : m,
        );
        patchConversation(queryClient, conversationId, (c) =>
          c.lastMessage && ids.has(c.lastMessage.id)
            ? { ...c, lastMessage: { ...c.lastMessage, status: maxStatus(c.lastMessage.status, "delivered") } }
            : c,
        );
      },

      "message:read": ({ conversationId, readerId, readAt, upTo }) => {
        if (readerId === me.id) return;
        updateMessages(queryClient, conversationId, (m) =>
          m.senderId === me.id && m.status !== "read" && !m.id.startsWith("local:") && m.createdAt <= upTo
            ? { ...m, status: "read", readAt, deliveredAt: m.deliveredAt ?? readAt }
            : m,
        );
        patchConversation(queryClient, conversationId, (c) =>
          c.lastMessage && c.lastMessage.senderId === me.id && c.lastMessage.createdAt <= upTo
            ? { ...c, lastMessage: { ...c.lastMessage, status: "read" } }
            : c,
        );
      },

      "conversation:updated": ({ conversation }) => {
        let next = conversation;
        if (isViewing(conversation.id) && conversation.unreadCount > 0) {
          next = { ...conversation, unreadCount: 0 };
          markConversationRead(queryClient, conversation.id);
        }
        upsertConversation(queryClient, next);
        seedPresence([next.participant]);
      },

      "typing:start": ({ conversationId, userId }) => setTyping(conversationId, userId, true),
      "typing:stop": ({ conversationId, userId }) => setTyping(conversationId, userId, false),

      "user:online": ({ userId, status, lastSeenAt }) => setPresence(userId, { status, lastSeenAt }),
      "user:offline": ({ userId, lastSeenAt }) => setPresence(userId, { status: "offline", lastSeenAt }),

      "notification:new": async ({ notification }) => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
        if (isViewing(notification.conversationId)) return;
        const open = () => router.push(`/chat/${notification.conversationId}`);
        const name = notification.actor.name;
        let preview = notification.preview;
        if (notification.type === "message" && notification.e2ee) {
          // Decrypted here, on the device; the server only sent ciphertext.
          preview = await openPreview(
            notification.e2ee,
            { conversationId: notification.conversationId, senderId: notification.actor.id },
            { meId: me.id, peerId: notification.actor.id },
          ).catch(() => notification.preview);
        }
        const body =
          notification.type === "request"
            ? "Wants to chat with you"
            : notification.type === "request_accepted"
              ? "Accepted your chat request"
              : preview || "Sent you a message";
        toast.custom(
          (id) => (
            <button
              type="button"
              onClick={() => {
                toast.dismiss(id);
                open();
              }}
              className="flex w-[min(22rem,calc(100vw-2rem))] items-center gap-3 rounded-xl border border-border bg-popover p-3 text-left shadow-xl"
            >
              <UserAvatar user={notification.actor} size="md" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{name}</span>
                <span className="block truncate text-sm text-muted-foreground">{body}</span>
              </span>
            </button>
          ),
          { id: `notif-${notification.conversationId}`, duration: 5000 },
        );
        if (document.visibilityState === "hidden" || !findConversation(queryClient, notification.conversationId)) {
          showDesktopNotification(name, {
            body,
            tag: notification.conversationId,
            icon: notification.actor.avatarUrl,
            onClick: open,
          });
        } else if (document.visibilityState === "visible" && !document.hasFocus()) {
          showDesktopNotification(name, { body, tag: notification.conversationId, onClick: open });
        }
      },

      "user:updated": ({ user }) => {
        const previous = queryClient.getQueryData<typeof user>(queryKeys.me);
        queryClient.setQueryData(queryKeys.me, user);
        if (user.emailVerified && !previous?.emailVerified) toast.success("Email verified — you can post on the Feed now");
        // Keys were set up or reset on another device: reload them here.
        const state = e2eeStore.get();
        const knownKeyId = state.status === "locked" || state.status === "unlocked" ? state.keys.keyId : null;
        if ((user.e2ee?.keyId ?? null) !== knownKeyId && state.status !== "loading") {
          clearE2EECaches();
          void initE2EE(user.id);
        }
      },

      "session:revoked": () => {
        toast.error("You were signed out of this session.");
        void forgetDevice().finally(() => window.dispatchEvent(new Event(UNAUTHORIZED_EVENT)));
      },
    };

    for (const [event, handler] of Object.entries(handlers)) {
      socket.on(event as keyof ServerToClientEvents, handler as never);
    }
    return () => {
      for (const [event, handler] of Object.entries(handlers)) {
        socket.off(event as keyof ServerToClientEvents, handler as never);
      }
      if (deliveredTimer) clearTimeout(deliveredTimer);
    };
  }, [me.id, queryClient, router, socket]);
}
