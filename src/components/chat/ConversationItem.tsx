"use client";

import { memo, useMemo } from "react";
import Link from "next/link";
import { Ban } from "lucide-react";
import { openContextFor, usePreviewText } from "@/hooks/useE2EE";
import { usePresence } from "@/hooks/usePresence";
import { useIsTyping } from "@/hooks/useTyping";
import { formatListTimestamp } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ConversationDTO } from "@/types";
import { MessageStatusIcon } from "./MessageStatusIcon";
import { UserAvatar } from "./UserAvatar";

export const ConversationItem = memo(function ConversationItem({
  conversation,
  active,
  meId,
}: {
  conversation: ConversationDTO;
  active: boolean;
  meId: string;
}) {
  const { participant, lastMessage, unreadCount } = conversation;
  const hidden = participant.restricted || conversation.isBlockedByMe;
  const presence = usePresence(hidden ? null : participant.id, participant.presence);
  const typing = useIsTyping(conversation.id, participant.id);
  const mine = lastMessage?.senderId === meId;
  const cryptoContext = useMemo(() => openContextFor(conversation, meId), [conversation, meId]);
  const preview = usePreviewText(
    lastMessage && !lastMessage.deleted ? lastMessage.e2ee : null,
    lastMessage ? { conversationId: conversation.id, senderId: lastMessage.senderId } : null,
    cryptoContext,
    lastMessage?.preview ?? "",
  );

  return (
    <Link
      href={`/chat/${conversation.id}`}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        active ? "bg-primary-soft" : "hover:bg-accent",
      )}
    >
      <UserAvatar user={participant} status={hidden ? null : presence?.status} size="lg" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium">{participant.name}</span>
          <time
            dateTime={conversation.lastActivityAt}
            className={cn("shrink-0 text-xs", unreadCount > 0 ? "font-medium text-primary" : "text-muted-foreground")}
          >
            {formatListTimestamp(conversation.lastActivityAt)}
          </time>
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <span className={cn("flex min-w-0 items-center gap-1 text-sm", unreadCount > 0 ? "text-foreground" : "text-muted-foreground")}>
            {typing ? (
              <span className="truncate font-medium text-primary">typing…</span>
            ) : conversation.restriction === "request_received" ? (
              <span className="truncate font-medium text-primary">Wants to chat with you</span>
            ) : conversation.restriction === "request_pending" ? (
              <span className="truncate">Request sent · waiting</span>
            ) : conversation.restriction === "request_declined" ? (
              <span className="truncate">Request declined</span>
            ) : conversation.restriction === "encryption_pending" && !lastMessage ? (
              <span className="truncate">Waiting for @{participant.username} to set up encryption</span>
            ) : conversation.isBlockedByMe ? (
              <span className="flex items-center gap-1 truncate">
                <Ban className="size-3.5" /> Blocked
              </span>
            ) : lastMessage ? (
              <>
                {mine && !lastMessage.deleted && <MessageStatusIcon status={lastMessage.status} />}
                <span className={cn("truncate", lastMessage.deleted && "italic")}>
                  {mine && !lastMessage.deleted ? "You: " : ""}
                  {preview || "Message"}
                </span>
              </>
            ) : (
              <span className="truncate">@{participant.username}</span>
            )}
          </span>
          {unreadCount > 0 && (
            <span
              aria-label={`${unreadCount} unread`}
              className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
});
