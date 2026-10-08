"use client";

import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import type { Paginated, PostDTO } from "@/types";

export const FEED_KEY = ["feed"] as const;

type FeedData = InfiniteData<Paginated<PostDTO>, string | null>;

export function prependPost(qc: QueryClient, post: PostDTO) {
  qc.setQueryData<FeedData>(FEED_KEY, (data) => {
    if (!data) return data;
    if (data.pages.some((p) => p.items.some((x) => x.id === post.id))) return data;
    const [first, ...rest] = data.pages;
    return { ...data, pages: [{ ...(first ?? { nextCursor: null }), items: [post, ...(first?.items ?? [])] }, ...rest] };
  });
}

export function removePost(qc: QueryClient, postId: string) {
  qc.setQueryData<FeedData>(FEED_KEY, (data) =>
    data ? { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.filter((x) => x.id !== postId) })) } : data,
  );
}

export function hasPost(qc: QueryClient, postId: string): boolean {
  return Boolean(qc.getQueryData<FeedData>(FEED_KEY)?.pages.some((p) => p.items.some((x) => x.id === postId)));
}
