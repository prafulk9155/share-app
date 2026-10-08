"use client";

import { useEffect, useRef } from "react";
import { RotateCw } from "lucide-react";
import { useCurrentUser } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useConversations } from "@/hooks/useConversations";
import { ConversationItem } from "./ConversationItem";
import { NoConversations } from "./EmptyStates";

export function ConversationListSkeleton({ rows = 7 }: { rows?: number }) {
  return (
    <div className="space-y-1 px-2" aria-label="Loading conversations" role="status">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-2.5">
          <Skeleton className="size-12 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ConversationList({ activeId }: { activeId: string | null }) {
  const me = useCurrentUser();
  const { conversations, isPending, isError, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useConversations();
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  if (isPending) return <ConversationListSkeleton />;
  if (isError) {
    return (
      <div className="px-6 py-10 text-center text-sm text-muted-foreground">
        <p>Couldn&apos;t load your conversations.</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>
          <RotateCw /> Retry
        </Button>
      </div>
    );
  }
  if (conversations.length === 0) return <NoConversations />;

  const requests = conversations.filter((c) => c.restriction === "request_received");
  const chats = conversations.filter((c) => c.restriction !== "request_received");

  return (
    <nav aria-label="Conversations" className="space-y-0.5 px-2 pb-4">
      {requests.length > 0 && (
        <section aria-label="Chat requests" className="mb-2 rounded-xl border border-primary/25 bg-primary-soft/40 p-1">
          <h2 className="flex items-center justify-between px-3 pt-1.5 pb-1 text-xs font-semibold tracking-wide text-primary uppercase">
            Requests
            <span className="rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">{requests.length}</span>
          </h2>
          {requests.map((conversation) => (
            <ConversationItem key={conversation.id} conversation={conversation} active={conversation.id === activeId} meId={me.id} />
          ))}
        </section>
      )}
      {chats.map((conversation) => (
        <ConversationItem key={conversation.id} conversation={conversation} active={conversation.id === activeId} meId={me.id} />
      ))}
      <div ref={sentinel} className="h-4" />
      {isFetchingNextPage && <ConversationListSkeleton rows={2} />}
    </nav>
  );
}
