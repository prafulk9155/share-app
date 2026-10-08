"use client";

import { memo, useState } from "react";
import { Ban, Copy, Lock, MoreHorizontal, Pencil, Reply, RotateCw, Trash2 } from "lucide-react";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { formatTime, isEmojiOnly } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMessagePayload, type RenderPayload } from "@/hooks/useE2EE";
import type { MessageDTO } from "@/types";
import { FileMessage } from "./FileMessage";
import { ImageMessage, toViewerImages } from "./ImageMessage";
import type { ViewerImage } from "./ImageViewer";
import { MessageStatusIcon } from "./MessageStatusIcon";

const URL_PATTERN = /(https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])/g;

/** Plain text with safe, clickable links (React escapes everything else). */
export function Linkified({ text }: { text: string }) {
  const parts = text.split(URL_PATTERN);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow ugc" className="break-all underline underline-offset-2 opacity-95 hover:opacity-100">
            {part}
          </a>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

export interface MessageActions {
  onReply: (message: MessageDTO, payload: RenderPayload) => void;
  onEdit: (message: MessageDTO, payload: RenderPayload) => void;
  onDelete: (message: MessageDTO) => void;
  onCopy: (text: string) => void;
  onRetry: (clientId: string) => void;
  onDiscard: (clientId: string) => void;
  onOpenImages: (images: ViewerImage[], index: number) => void;
  onJumpTo: (messageId: string) => void;
}

interface MessageBubbleProps extends MessageActions {
  message: MessageDTO;
  mine: boolean;
  groupedWithPrev: boolean;
  groupedWithNext: boolean;
  canWrite: boolean;
  replyAuthorName: (senderId: string) => string;
}

export const MessageBubble = memo(function MessageBubble(props: MessageBubbleProps) {
  const { message, mine, groupedWithPrev, groupedWithNext, canWrite, replyAuthorName } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const decrypted = useMessagePayload(message);
  const payload = decrypted.payload;
  const local = message.id.startsWith("local:");
  const deleted = Boolean(message.deletedAt);
  const pending = message.status === "pending";
  const failed = message.status === "failed";
  const text = payload?.text ?? "";
  const attachments = payload?.attachments ?? [];
  const images = attachments.filter((a) => a.kind === "image");
  const files = attachments.filter((a) => a.kind === "file");
  const emojiOnly = !deleted && Boolean(payload) && attachments.length === 0 && isEmojiOnly(text);

  const canReply = canWrite && !deleted && !local && Boolean(payload);
  const canCopy = !deleted && text.length > 0;
  // The edit window is checked when the action runs (and enforced server-side).
  const canEdit = mine && canWrite && !deleted && !local && message.type === "text" && Boolean(payload);
  const canDelete = mine && !deleted && !local;

  const items = [
    canReply && { key: "reply", label: "Reply", icon: Reply, run: () => props.onReply(message, payload!) },
    canCopy && { key: "copy", label: "Copy", icon: Copy, run: () => props.onCopy(text) },
    canEdit && { key: "edit", label: "Edit", icon: Pencil, run: () => props.onEdit(message, payload!) },
    failed && message.clientId && { key: "retry", label: "Retry", icon: RotateCw, run: () => props.onRetry(message.clientId!) },
    canDelete && { key: "delete", label: "Delete", icon: Trash2, destructive: true, run: () => props.onDelete(message) },
    failed && message.clientId && { key: "discard", label: "Remove", icon: Trash2, destructive: true, run: () => props.onDiscard(message.clientId!) },
  ].filter(Boolean) as { key: string; label: string; icon: typeof Reply; destructive?: boolean; run: () => void }[];

  const radius = mine
    ? cn("rounded-2xl", groupedWithPrev && "rounded-tr-md", groupedWithNext && "rounded-br-md")
    : cn("rounded-2xl", groupedWithPrev && "rounded-tl-md", groupedWithNext && "rounded-bl-md");

  const footer = (
    <span className={cn("ml-auto flex shrink-0 items-center gap-1 pl-3 text-[11px] leading-none", mine && !emojiOnly ? "text-bubble-mine-foreground/75" : "text-muted-foreground")}>
      {message.editedAt && !deleted && <span>edited</span>}
      <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
      {mine && !deleted && <MessageStatusIcon status={message.status} onBubble={!emojiOnly} />}
    </span>
  );

  const bubble = (
    <div
      className={cn(
        "group/message relative flex max-w-[85%] flex-col sm:max-w-[70%] lg:max-w-[62%]",
        mine ? "items-end self-end" : "items-start self-start",
      )}
    >
      <div
        className={cn(
          "relative min-w-0 max-w-full",
          emojiOnly ? "px-1" : cn("px-3 py-2 shadow-sm", radius),
          !emojiOnly && (mine ? "bg-bubble-mine text-bubble-mine-foreground" : "bg-bubble-theirs text-bubble-theirs-foreground"),
          (images.length > 0 || files.length > 0) && !emojiOnly && "p-1.5",
          pending && "opacity-80",
          failed && "ring-1 ring-destructive/60",
        )}
      >
        {deleted ? (
          <span className={cn("flex items-center gap-1.5 text-sm italic", mine ? "opacity-80" : "text-muted-foreground")}>
            <Ban className="size-3.5" /> This message was deleted
            {footer}
          </span>
        ) : !payload ? (
          <span className={cn("flex items-center gap-1.5 text-sm italic", mine ? "opacity-80" : "text-muted-foreground")}>
            <Lock className="size-3.5" />
            {decrypted.status === "error" ? decrypted.error : "Decrypting…"}
            {footer}
          </span>
        ) : (
          <>
            {payload.reply && (
              <button
                type="button"
                onClick={() => !payload.reply!.deleted && props.onJumpTo(payload.reply!.messageId)}
                className={cn(
                  "mb-1.5 block w-full rounded-lg border-l-[3px] px-2.5 py-1.5 text-left text-xs",
                  mine ? "border-white/70 bg-white/12" : "border-primary bg-background/60",
                  (images.length > 0 || files.length > 0) && "mt-0.5",
                )}
              >
                <span className="block font-semibold">{replyAuthorName(payload.reply.senderId)}</span>
                <span className="line-clamp-2 opacity-85">{payload.reply.deleted ? "Message deleted" : payload.reply.snippet || "Attachment"}</span>
              </button>
            )}
            {images.length > 0 && (
              <ImageMessage
                images={images}
                clientId={message.clientId}
                pending={pending || failed}
                onOpen={(index) => props.onOpenImages(toViewerImages(images), index)}
              />
            )}
            {files.length > 0 && (
              <div className={cn("flex flex-col gap-1.5", images.length > 0 && "mt-1.5")}>
                {files.map((file) => (
                  <FileMessage key={file.id} file={file} clientId={message.clientId} pending={pending || failed} mine={mine} />
                ))}
              </div>
            )}
            {text ? (
              <div className={cn("flex flex-wrap items-end", attachments.length > 0 && "px-1.5 pt-1.5 pb-0.5")}>
                <p className={cn("min-w-0 text-[15px] leading-relaxed break-words whitespace-pre-wrap", emojiOnly && "text-4xl leading-tight")}>
                  <Linkified text={text} />
                </p>
                {footer}
              </div>
            ) : (
              <div className="flex px-1.5 pt-1">{footer}</div>
            )}
          </>
        )}
      </div>

      {items.length > 0 && (
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Message actions"
              className={cn(
                "absolute top-1 flex size-7 items-center justify-center rounded-full border border-border bg-popover text-muted-foreground opacity-0 shadow-sm transition group-hover/message:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100",
                mine ? "-left-9" : "-right-9",
              )}
            >
              <MoreHorizontal className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align={mine ? "end" : "start"}>
            {items.map((item, i) => (
              <div key={item.key}>
                {item.destructive && i > 0 && !items[i - 1]?.destructive && <DropdownMenuSeparator />}
                <DropdownMenuItem variant={item.destructive ? "destructive" : undefined} onSelect={item.run}>
                  <item.icon /> {item.label}
                </DropdownMenuItem>
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );

  return (
    <div
      data-message-id={message.id}
      className={cn("cv-auto flex flex-col px-3 sm:px-4", groupedWithPrev ? "mt-0.5" : "mt-3")}
    >
      {items.length > 0 ? (
        <ContextMenu>
          <ContextMenuTrigger asChild>{bubble}</ContextMenuTrigger>
          <ContextMenuContent>
            {items.map((item, i) => (
              <div key={item.key}>
                {item.destructive && i > 0 && !items[i - 1]?.destructive && <ContextMenuSeparator />}
                <ContextMenuItem variant={item.destructive ? "destructive" : undefined} onSelect={item.run}>
                  <item.icon /> {item.label}
                </ContextMenuItem>
              </div>
            ))}
          </ContextMenuContent>
        </ContextMenu>
      ) : (
        bubble
      )}
    </div>
  );
});
