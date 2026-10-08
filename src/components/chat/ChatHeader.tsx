"use client";

import Link from "next/link";
import { ArrowLeft, Ban, EllipsisVertical, Flag, PanelRightClose, PanelRightOpen, ScreenShare, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Hint } from "@/components/ui/tooltip";
import { usePresence } from "@/hooks/usePresence";
import { useIsTyping } from "@/hooks/useTyping";
import type { ConversationDTO } from "@/types";
import { PresenceText } from "./PresenceText";
import { TypingDots } from "./TypingIndicator";
import { UserAvatar } from "./UserAvatar";

export function ChatHeader({
  conversation,
  panelOpen,
  onTogglePanel,
  onToggleBlock,
  onReport,
  onStartScreenShare,
  isScreenSharing,
}: {
  conversation: ConversationDTO;
  panelOpen: boolean;
  onTogglePanel: () => void;
  onToggleBlock: () => void;
  onReport: () => void;
  onStartScreenShare?: () => void;
  isScreenSharing?: boolean;
}) {
  const { participant } = conversation;
  const hidden = participant.restricted || conversation.isBlockedByMe;
  const presence = usePresence(hidden ? null : participant.id, participant.presence);
  const typing = useIsTyping(conversation.id, participant.id);

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border bg-panel px-2 sm:px-4">
      <Button asChild variant="ghost" size="icon" className="md:hidden" aria-label="Back to conversations">
        <Link href="/chat">
          <ArrowLeft className="size-5" />
        </Link>
      </Button>
      <button type="button" onClick={onTogglePanel} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
        <UserAvatar user={participant} status={hidden ? null : presence?.status} size="md" />
        <span className="min-w-0">
          <span className="flex items-baseline gap-2">
            <span className="truncate font-semibold">{participant.name}</span>
            <span className="hidden truncate text-sm text-muted-foreground sm:inline">@{participant.username}</span>
          </span>
          <span className="block text-xs text-muted-foreground" aria-live="polite">
            {hidden ? (
              <span className="sm:hidden">@{participant.username}</span>
            ) : typing ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                <TypingDots /> typing…
              </span>
            ) : (
              <PresenceText presence={presence} />
            )}
          </span>
        </span>
      </button>

      {onStartScreenShare && (
        <Hint label={isScreenSharing ? "Screen share active" : "Share screen"}>
          <Button
            variant={isScreenSharing ? "default" : "ghost"}
            size="icon"
            onClick={onStartScreenShare}
            disabled={Boolean(hidden || !conversation.canMessage)}
            aria-label={isScreenSharing ? "Screen share active" : "Share screen"}
            className={isScreenSharing ? "bg-primary text-primary-foreground shadow-sm animate-pulse" : ""}
          >
            <ScreenShare className="size-5" />
          </Button>
        </Hint>
      )}

      <Hint label={panelOpen ? "Hide details" : "Show details"}>
        <Button variant="ghost" size="icon" onClick={onTogglePanel} aria-label={panelOpen ? "Hide details" : "Show details"} aria-pressed={panelOpen}>
          {panelOpen ? <PanelRightClose className="size-5" /> : <PanelRightOpen className="size-5" />}
        </Button>
      </Hint>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Conversation options">
            <EllipsisVertical className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onTogglePanel}>
            <UserRound /> View profile
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onToggleBlock} variant={conversation.isBlockedByMe ? undefined : "destructive"}>
            <Ban /> {conversation.isBlockedByMe ? "Unblock" : "Block"} @{participant.username}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onReport} variant="destructive">
            <Flag /> Report
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
