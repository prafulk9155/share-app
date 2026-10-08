"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDaySeparator, isSameDay } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MessageDTO } from "@/types";
import { MessageBubble, type MessageActions } from "./MessageBubble";

const GROUP_WINDOW_MS = 5 * 60 * 1000;
const PIN_THRESHOLD_PX = 140;

function groupable(a: MessageDTO | undefined, b: MessageDTO | undefined) {
  if (!a || !b || a.senderId !== b.senderId || !isSameDay(a.createdAt, b.createdAt)) return false;
  return Math.abs(new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) < GROUP_WINDOW_MS;
}

export function MessageListSkeleton() {
  return (
    <div className="flex flex-1 flex-col justify-end gap-3 p-4" role="status" aria-label="Loading messages">
      {[60, 40, 72, 30, 55, 45].map((w, i) => (
        <div key={i} className={cn("flex", i % 2 ? "justify-end" : "justify-start")}>
          <Skeleton className="h-10 rounded-2xl" style={{ width: `${w}%`, maxWidth: 420 }} />
        </div>
      ))}
      <span className="sr-only">Loading messages…</span>
    </div>
  );
}

interface MessageListProps extends Omit<MessageActions, "onJumpTo"> {
  messages: MessageDTO[];
  meId: string;
  canWrite: boolean;
  nameFor: (senderId: string) => string;
  hasOlder: boolean;
  loadingOlder: boolean;
  loadOlder: () => void;
  empty: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * Chronological message list with reverse infinite scrolling:
 * - older pages load when the top comes into view,
 * - the viewport stays anchored when they are prepended,
 * - new messages stick to the bottom only if the reader is already there.
 */
export function MessageList({ messages, meId, canWrite, nameFor, hasOlder, loadingOlder, loadOlder, empty, footer, ...actions }: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const snapshot = useRef<{ firstId?: string; lastId?: string; scrollHeight: number }>({ scrollHeight: 0 });
  const initialised = useRef(false);
  const [unseen, setUnseen] = useState(0);
  const [showJump, setShowJump] = useState(false);
  const replyAuthorName = useCallback((id: string) => (id === meId ? "You" : nameFor(id)), [meId, nameFor]);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    pinned.current = distance < PIN_THRESHOLD_PX;
    snapshot.current.scrollHeight = el.scrollHeight;
    setShowJump(distance > 400);
    if (pinned.current) setUnseen(0);
  }, []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const prev = snapshot.current;
    const first = messages[0]?.id;
    const last = messages.at(-1)?.id;

    if (!initialised.current) {
      if (messages.length > 0) {
        el.scrollTop = el.scrollHeight;
        initialised.current = true;
      }
    } else if (prev.firstId && first !== prev.firstId && last === prev.lastId) {
      // Older history was prepended: keep what the reader is looking at in place.
      el.scrollTop += el.scrollHeight - prev.scrollHeight;
    } else if (last && last !== prev.lastId) {
      const newest = messages.at(-1)!;
      if (newest.senderId === meId || pinned.current) {
        scrollToBottom(newest.senderId !== meId);
        pinned.current = true;
      } else {
        setUnseen((n) => n + 1);
      }
    }
    snapshot.current = { firstId: first, lastId: last, scrollHeight: el.scrollHeight };
  }, [messages, meId, scrollToBottom]);

  // Images and late layout shifts: stay glued to the bottom when pinned.
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const observer = new ResizeObserver(() => {
      const el = scrollRef.current;
      if (!el) return;
      if (pinned.current) el.scrollTop = el.scrollHeight;
      snapshot.current.scrollHeight = el.scrollHeight;
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const target = topRef.current;
    const root = scrollRef.current;
    if (!target || !root || !hasOlder) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !loadingOlder && initialised.current) loadOlder();
      },
      { root, rootMargin: "600px 0px 0px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasOlder, loadOlder, loadingOlder]);

  const jumpTo = useCallback((messageId: string) => {
    const node = scrollRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"]`);
    if (!node) {
      toast("That message is further back in the history.");
      return;
    }
    node.scrollIntoView({ block: "center", behavior: "smooth" });
    node.animate([{ backgroundColor: "color-mix(in oklch, var(--primary) 18%, transparent)" }, { backgroundColor: "transparent" }], {
      duration: 1600,
      easing: "ease-out",
    });
  }, []);

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="thin-scrollbar absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-contain"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Messages"
      >
        <div ref={contentRef} className="flex min-h-full flex-col pb-3">
          <div ref={topRef} className="h-px" />
          {hasOlder ? (
            <div className="flex h-10 items-center justify-center text-xs text-muted-foreground">
              {loadingOlder && (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="size-3.5 animate-spin" /> Loading messages…
                </span>
              )}
            </div>
          ) : (
            messages.length > 0 && <p className="py-4 text-center text-xs text-muted-foreground">This is the start of your conversation.</p>
          )}

          {messages.length === 0 ? (
            <div className="flex flex-1 items-center justify-center">{empty}</div>
          ) : (
            <div className="mt-auto">
              {messages.map((message, i) => {
                const prev = messages[i - 1];
                const next = messages[i + 1];
                const newDay = !prev || !isSameDay(prev.createdAt, message.createdAt);
                return (
                  <div key={message.clientId ?? message.id}>
                    {newDay && (
                      <div className="sticky top-2 z-10 my-3 flex justify-center">
                        <span className="rounded-full border border-border bg-background/85 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur">
                          {formatDaySeparator(message.createdAt)}
                        </span>
                      </div>
                    )}
                    <MessageBubble
                      message={message}
                      mine={message.senderId === meId}
                      groupedWithPrev={!newDay && groupable(prev, message)}
                      groupedWithNext={groupable(message, next)}
                      canWrite={canWrite}
                      replyAuthorName={replyAuthorName}
                      onJumpTo={jumpTo}
                      {...actions}
                    />
                  </div>
                );
              })}
            </div>
          )}
          {footer}
        </div>
      </div>

      <AnimatePresence>
        {(showJump || unseen > 0) && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            onClick={() => {
              scrollToBottom(true);
              setUnseen(0);
            }}
            className="absolute right-4 bottom-4 flex items-center gap-1.5 rounded-full border border-border bg-popover px-3 py-2 text-sm font-medium shadow-lg"
            aria-label={unseen > 0 ? `${unseen} new messages, jump to latest` : "Jump to latest"}
          >
            <ArrowDown className="size-4" />
            {unseen > 0 && <span>{unseen} new</span>}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
