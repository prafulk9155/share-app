"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Ban, CalendarDays, Download, Flag, ImageIcon, Loader2, Lock, MessageCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnimatedTabs, TabPanel } from "@/components/ui/tabs";
import { usePresence } from "@/hooks/usePresence";
import { api } from "@/lib/client/api";
import { queryKeys } from "@/lib/client/query-keys";
import { formatBytes, formatJoined, middleTruncate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AttachmentDTO, ConversationDTO, MediaItemDTO, Paginated } from "@/types";
import { FileTypeIcon } from "./FileMessage";
import { PresenceText } from "./PresenceText";
import { UserAvatar } from "./UserAvatar";

function useMedia(conversationId: string, kind: "image" | "file", enabled: boolean) {
  return useInfiniteQuery({
    queryKey: queryKeys.media(conversationId, kind),
    queryFn: ({ pageParam, signal }) =>
      api<Paginated<MediaItemDTO>>(
        `/api/conversations/${conversationId}/media?kind=${kind}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
        { signal },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  });
}

function LoadMore({ onVisible, active }: { onVisible: () => void; active: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active || !ref.current) return;
    const observer = new IntersectionObserver(([e]) => e?.isIntersecting && onVisible());
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [active, onVisible]);
  return <div ref={ref} className="h-2" />;
}

function SharedMedia({ conversationId, onOpen }: { conversationId: string; onOpen: (images: AttachmentDTO[], index: number) => void }) {
  const media = useMedia(conversationId, "image", true);
  const items = useMemo(() => media.data?.pages.flatMap((p) => p.items) ?? [], [media.data]);
  if (media.isPending) return <PanelLoading />;
  if (items.length === 0) return <PanelEmpty icon={ImageIcon} text="Photos you share will appear here" />;
  return (
    <>
      <div className="grid grid-cols-3 gap-1">
        {items.map((item, index) => (
          <button
            key={`${item.messageId}-${item.fileId}`}
            type="button"
            onClick={() => onOpen(items, index)}
            className="aspect-square overflow-hidden rounded-md bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.thumbnailUrl ?? item.url} alt={item.originalName} loading="lazy" className="size-full object-cover" />
          </button>
        ))}
      </div>
      <LoadMore active={Boolean(media.hasNextPage) && !media.isFetchingNextPage} onVisible={() => void media.fetchNextPage()} />
    </>
  );
}

function SharedFiles({ conversationId }: { conversationId: string }) {
  const files = useMedia(conversationId, "file", true);
  const items = useMemo(() => files.data?.pages.flatMap((p) => p.items) ?? [], [files.data]);
  if (files.isPending) return <PanelLoading />;
  if (items.length === 0) return <PanelEmpty icon={Download} text="Documents you share will appear here" />;
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        return (
          <li key={`${item.messageId}-${item.fileId}`}>
            <a href={`${item.url}?download=1`} download={item.originalName} className="flex items-center gap-3 rounded-lg p-2 transition hover:bg-accent">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <FileTypeIcon mimeType={item.mimeType} name={item.originalName} className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{middleTruncate(item.originalName, 28)}</span>
                <span className="block text-xs text-muted-foreground">
                  {formatBytes(item.size)} · {new Date(item.createdAt).toLocaleDateString()}
                </span>
              </span>
              <Download className="size-4 shrink-0 text-muted-foreground" />
            </a>
          </li>
        );
      })}
      <LoadMore active={Boolean(files.hasNextPage) && !files.isFetchingNextPage} onVisible={() => void files.fetchNextPage()} />
    </ul>
  );
}

function PanelLoading() {
  return (
    <div className="flex justify-center py-8 text-muted-foreground" role="status">
      <Loader2 className="size-5 animate-spin" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

function PanelEmpty({ icon: Icon, text }: { icon: typeof Download; text: string }) {
  return (
    <div className="py-8 text-center text-sm text-muted-foreground">
      <Icon className="mx-auto mb-2 size-5" />
      {text}
    </div>
  );
}

/** Right-hand details panel: profile, shared media and files, actions. */
export function UserProfilePanel({
  conversation,
  onClose,
  onMessage,
  onToggleBlock,
  onReport,
  onOpenImages,
  className,
}: {
  conversation: ConversationDTO;
  onClose: () => void;
  onMessage: () => void;
  onToggleBlock: () => void;
  onReport: () => void;
  onOpenImages: (images: AttachmentDTO[], index: number) => void;
  className?: string;
}) {
  const { participant } = conversation;
  const hidden = participant.restricted || conversation.isBlockedByMe;
  const presence = usePresence(hidden ? null : participant.id, participant.presence);
  const [tab, setTab] = useState("media");

  return (
    <aside className={cn("flex h-full w-full flex-col bg-panel", className)} aria-label="Conversation details">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-4">
        <h2 className="font-semibold">Contact info</h2>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close details">
          <X />
        </Button>
      </div>
      <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col items-center px-6 pt-6 pb-5 text-center">
          <div className="rounded-full bg-[conic-gradient(from_180deg,var(--primary),transparent_60%,var(--primary))] p-[3px]">
            <div className="rounded-full bg-panel p-1">
              <UserAvatar user={participant} size="xl" status={hidden ? null : presence?.status} />
            </div>
          </div>
          <h3 className="mt-4 text-lg font-semibold">{participant.name}</h3>
          <div className="flex items-center justify-center gap-1.5">
            <p className="text-sm text-muted-foreground">@{participant.username}</p>
            {participant.profileLocked && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-500" title="Profile locked to new users">
                <Lock className="size-3" /> Locked
              </span>
            )}
          </div>
          {!hidden && <PresenceText presence={presence} className="mt-2 text-sm text-muted-foreground" />}
          {participant.restricted ? (
            <p className="mt-4 text-sm text-muted-foreground">This profile isn&apos;t available.</p>
          ) : (
            <>
              {participant.bio && <p className="mt-4 text-sm leading-relaxed whitespace-pre-wrap">{participant.bio}</p>}
              {participant.joinedAt && (
                <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CalendarDays className="size-3.5" /> Joined {formatJoined(participant.joinedAt)}
                </p>
              )}
            </>
          )}
          <div className="mt-5 grid w-full grid-cols-3 gap-2">
            <Button variant="secondary" className="h-auto flex-col gap-1 py-2.5 text-xs" onClick={onMessage} disabled={!conversation.canMessage}>
              <MessageCircle /> Message
            </Button>
            <Button variant="secondary" className="h-auto flex-col gap-1 py-2.5 text-xs" onClick={onToggleBlock}>
              <Ban /> {conversation.isBlockedByMe ? "Unblock" : "Block"}
            </Button>
            <Button variant="secondary" className="h-auto flex-col gap-1 py-2.5 text-xs text-destructive" onClick={onReport}>
              <Flag /> Report
            </Button>
          </div>
        </div>

        <div className="border-t border-border px-4 pt-4 pb-6">
          <AnimatedTabs
            layoutId={`panel-tab-${conversation.id}`}
            tabs={[
              { value: "media", title: "Media" },
              { value: "files", title: "Files" },
            ]}
            value={tab}
            onValueChange={setTab}
            className="mb-3"
          />
          <TabPanel value={tab}>
            {tab === "media" ? <SharedMedia conversationId={conversation.id} onOpen={onOpenImages} /> : <SharedFiles conversationId={conversation.id} />}
          </TabPanel>
        </div>
      </div>
    </aside>
  );
}
