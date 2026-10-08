"use client";

import { useEffect, useMemo } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client/api";
import { findConversation, upsertConversation } from "@/lib/client/cache";
import { queryKeys } from "@/lib/client/query-keys";
import { seedPresence } from "@/lib/client/stores";
import type { ConversationDTO, Paginated } from "@/types";

export function useConversations() {
  const query = useInfiniteQuery({
    queryKey: queryKeys.conversations,
    queryFn: ({ pageParam, signal }) =>
      api<Paginated<ConversationDTO>>(`/api/conversations${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ""}`, { signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  const conversations = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);

  useEffect(() => {
    seedPresence(conversations.map((c) => c.participant));
  }, [conversations]);

  return { ...query, conversations };
}

/** One conversation: served from the list cache when possible, fetched otherwise. */
export function useConversation(conversationId: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: queryKeys.conversation(conversationId),
    queryFn: ({ signal }) => api<{ conversation: ConversationDTO }>(`/api/conversations/${conversationId}`, { signal }).then((r) => r.conversation),
    initialData: () => findConversation(queryClient, conversationId),
    staleTime: 30_000,
  });
}

/** Opens (get-or-create) the direct conversation with a user — no request/accept step. */
export function useOpenConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (target: { username: string } | { userId: string }) =>
      api<{ conversation: ConversationDTO }>("/api/conversations/direct", { body: target }).then((r) => r.conversation),
    onSuccess: (conversation) => {
      upsertConversation(queryClient, conversation);
      seedPresence([conversation.participant]);
    },
  });
}

/** Conversations needing attention: unread messages or incoming chat requests. */
export function useTotalUnread(): number {
  const { conversations } = useConversations();
  return conversations.reduce((sum, c) => sum + (c.unreadCount > 0 || c.restriction === "request_received" ? 1 : 0), 0);
}
