"use client";

import { useCallback, useMemo } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCurrentUser } from "@/components/providers/session-provider";
import { api, errorMessage } from "@/lib/client/api";
import { upsertMessage, updateMessages } from "@/lib/client/cache";
import { discardMessage, queueMessage, retryMessage, type StagedFile } from "@/lib/client/outbox";
import { queryKeys } from "@/lib/client/query-keys";
import { MESSAGES_PAGE_SIZE } from "@/lib/constants";
import type { MessageDTO, Paginated } from "@/types";
import type { MessageDeletedEvent } from "@/types/socket";

/**
 * Message history (cursor pagination, newest page first) plus the actions
 * of a conversation. New messages arrive via socket events into the same cache.
 */
export function useChat(conversationId: string) {
  const queryClient = useQueryClient();
  const me = useCurrentUser();

  const history = useInfiniteQuery({
    queryKey: queryKeys.messages(conversationId),
    queryFn: ({ pageParam, signal }) =>
      api<Paginated<MessageDTO>>(
        `/api/conversations/${conversationId}/messages?limit=${MESSAGES_PAGE_SIZE}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
        { signal },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: Infinity, // kept current by realtime events + reconnect resync
  });

  // Pages are newest-first; each page is oldest → newest.
  const messages = useMemo(() => {
    const pages = history.data?.pages ?? [];
    const out: MessageDTO[] = [];
    for (let i = pages.length - 1; i >= 0; i--) out.push(...pages[i]!.items);
    return out;
  }, [history.data]);

  const send = useCallback(
    (input: { content: string; files: StagedFile[]; replyTo: MessageDTO | null }) =>
      queueMessage(queryClient, { conversationId, senderId: me.id, ...input }),
    [conversationId, me.id, queryClient],
  );

  const editMutation = useMutation({
    mutationFn: ({ id, content }: { id: string; content: string }) =>
      api<{ message: MessageDTO }>(`/api/messages/${id}`, { method: "PATCH", body: { content } }).then((r) => r.message),
    onMutate: ({ id, content }) => {
      const now = new Date().toISOString();
      updateMessages(queryClient, conversationId, (m) => (m.id === id ? { ...m, content, editedAt: now } : m));
    },
    onSuccess: (message) => upsertMessage(queryClient, message),
    onError: (err) => {
      toast.error(errorMessage(err, "Couldn't edit message"));
      void queryClient.invalidateQueries({ queryKey: queryKeys.messages(conversationId) });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api<MessageDeletedEvent>(`/api/messages/${id}`, { method: "DELETE" }),
    onSuccess: ({ messageId, deletedAt }) =>
      updateMessages(queryClient, conversationId, (m) =>
        m.id === messageId ? { ...m, deletedAt, content: "", attachments: [], replyTo: null } : m,
      ),
    onError: (err) => toast.error(errorMessage(err, "Couldn't delete message")),
  });

  return {
    ...history,
    messages,
    send,
    edit: editMutation.mutate,
    remove: deleteMutation.mutate,
    retry: (clientId: string) => retryMessage(queryClient, conversationId, clientId),
    discard: (clientId: string) => discardMessage(queryClient, conversationId, clientId),
  };
}
