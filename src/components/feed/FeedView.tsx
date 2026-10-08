"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Newspaper, RotateCw } from "lucide-react";
import { ImageViewer, type ViewerImage } from "@/components/chat/ImageViewer";
import { useCurrentUser } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSocket } from "@/hooks/useSocket";
import { api } from "@/lib/client/api";
import { seedPresence } from "@/lib/client/stores";
import type { Paginated, PostDTO } from "@/types";
import { FEED_KEY, hasPost, prependPost, removePost } from "./feed-cache";
import { PostCard } from "./PostCard";
import { PostComposer } from "./PostComposer";
import { VerifyEmailBanner } from "./VerifyEmailBanner";

function FeedSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading posts">
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-3 rounded-2xl border border-border bg-panel p-4">
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-3 w-20" />
            </div>
          </div>
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}

/** Posts from everyone (except blocked users). New and deleted posts update live. */
export function FeedView() {
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const { socket, status } = useSocket();
  const [viewer, setViewer] = useState<ViewerImage | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const feed = useInfiniteQuery({
    queryKey: FEED_KEY,
    queryFn: ({ pageParam, signal }) =>
      api<Paginated<PostDTO>>(`/api/posts${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ""}`, { signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 30_000,
  });
  const posts = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);

  useEffect(() => {
    seedPresence(posts.map((p) => p.author));
  }, [posts]);

  // Live updates while the feed is open.
  useEffect(() => {
    if (status !== "connected") return;
    socket.emit("feed:subscribe");
    const onNew = ({ postId }: { postId: string }) => {
      if (hasPost(queryClient, postId)) return;
      api<{ post: PostDTO }>(`/api/posts/${postId}`)
        .then(({ post }) => prependPost(queryClient, post))
        .catch(() => undefined); // not visible to this viewer (e.g. blocked)
    };
    const onDeleted = ({ postId }: { postId: string }) => removePost(queryClient, postId);
    socket.on("post:new", onNew);
    socket.on("post:deleted", onDeleted);
    return () => {
      socket.emit("feed:unsubscribe");
      socket.off("post:new", onNew);
      socket.off("post:deleted", onDeleted);
    };
  }, [queryClient, socket, status]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !feed.hasNextPage) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && !feed.isFetchingNextPage) void feed.fetchNextPage();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [feed]);

  return (
    <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto bg-chat-surface">
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-6 sm:py-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Feed</h1>
          <p className="text-sm text-muted-foreground">What people on Pulse are sharing.</p>
        </div>

        {me.emailVerified ? <PostComposer /> : <VerifyEmailBanner />}

        {feed.isPending ? (
          <FeedSkeleton />
        ) : feed.isError ? (
          <div className="rounded-2xl border border-border bg-panel p-8 text-center text-sm text-muted-foreground">
            Couldn&apos;t load the feed.
            <Button variant="outline" size="sm" className="mt-3 flex mx-auto" onClick={() => void feed.refetch()}>
              <RotateCw /> Retry
            </Button>
          </div>
        ) : posts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-10 text-center">
            <Newspaper className="mx-auto mb-3 size-8 text-primary" />
            <p className="font-medium">No posts yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {me.emailVerified ? "Be the first to share something." : "Verify your email to write the first post."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((post) => (
              <PostCard key={post.id} post={post} onOpenImage={setViewer} />
            ))}
            <div ref={sentinel} className="h-4" />
            {feed.isFetchingNextPage && (
              <div className="flex justify-center py-4 text-muted-foreground">
                <Loader2 className="size-5 animate-spin" />
              </div>
            )}
            {!feed.hasNextPage && <p className="py-4 text-center text-xs text-muted-foreground">You&apos;re all caught up</p>}
          </div>
        )}
      </div>
      <ImageViewer images={viewer ? [viewer] : []} index={viewer ? 0 : null} onIndexChange={() => undefined} onClose={() => setViewer(null)} />
    </div>
  );
}
