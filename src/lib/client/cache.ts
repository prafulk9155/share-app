"use client";

import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import type { ConversationDTO, MessageDTO, MessageStatus, Paginated } from "@/types";
import { queryKeys } from "./query-keys";

/**
 * Cache mutation helpers. Socket events update the TanStack Query cache
 * directly — no polling, no refetch storms.
 */

export type MessagesData = InfiniteData<Paginated<MessageDTO>, string | null>;
export type ConversationsData = InfiniteData<Paginated<ConversationDTO>, string | null>;

const STATUS_RANK: Record<MessageStatus, number> = { failed: -1, pending: 0, sent: 1, delivered: 2, read: 3 };

/** Never downgrade a receipt (events can arrive out of order). */
export function maxStatus(a: MessageStatus, b: MessageStatus): MessageStatus {
  return STATUS_RANK[a] >= STATUS_RANK[b] ? a : b;
}

function byCreatedAt(a: MessageDTO, b: MessageDTO) {
  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1;
}

/** Inserts or replaces a message (matching by id or clientId) in the newest page. */
export function upsertMessage(qc: QueryClient, message: MessageDTO): void {
  qc.setQueryData<MessagesData>(queryKeys.messages(message.conversationId), (data) => {
    if (!data) return data;
    let replaced = false;
    const pages = data.pages.map((page) => {
      const items = page.items.map((m) => {
        if (m.id === message.id || (message.clientId && m.clientId === message.clientId)) {
          replaced = true;
          return { ...message, status: m.id === message.id ? maxStatus(m.status, message.status) : message.status };
        }
        return m;
      });
      return { ...page, items };
    });
    if (!replaced) {
      const first = pages[0] ?? { items: [], nextCursor: null };
      pages[0] = { ...first, items: [...first.items, message].sort(byCreatedAt) };
    }
    return { ...data, pages };
  });
}

export function updateMessages(qc: QueryClient, conversationId: string, update: (m: MessageDTO) => MessageDTO): void {
  qc.setQueryData<MessagesData>(queryKeys.messages(conversationId), (data) => {
    if (!data) return data;
    let changed = false;
    const pages = data.pages.map((page) => {
      const items = page.items.map((m) => {
        const next = update(m);
        if (next !== m) changed = true;
        return next;
      });
      return { ...page, items };
    });
    return changed ? { ...data, pages } : data;
  });
}

export function removeMessage(qc: QueryClient, conversationId: string, predicate: (m: MessageDTO) => boolean): void {
  qc.setQueryData<MessagesData>(queryKeys.messages(conversationId), (data) =>
    data ? { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.filter((m) => !predicate(m)) })) } : data,
  );
}

export function findMessage(qc: QueryClient, conversationId: string, predicate: (m: MessageDTO) => boolean): MessageDTO | undefined {
  const data = qc.getQueryData<MessagesData>(queryKeys.messages(conversationId));
  for (const page of data?.pages ?? []) {
    const found = page.items.find(predicate);
    if (found) return found;
  }
  return undefined;
}

/** Inserts/replaces a conversation and keeps the list ordered by activity. */
export function upsertConversation(qc: QueryClient, conversation: ConversationDTO): void {
  qc.setQueryData<ConversationDTO>(queryKeys.conversation(conversation.id), conversation);
  qc.setQueryData<ConversationsData>(queryKeys.conversations, (data) => {
    if (!data) return data;
    const pages = data.pages.map((p) => ({ ...p, items: p.items.filter((c) => c.id !== conversation.id) }));
    const first = pages[0] ?? { items: [], nextCursor: null };
    const items = [...first.items, conversation].sort((a, b) => (a.lastActivityAt < b.lastActivityAt ? 1 : -1));
    pages[0] = { ...first, items };
    return { ...data, pages };
  });
}

export function patchConversation(qc: QueryClient, id: string, patch: (c: ConversationDTO) => ConversationDTO): void {
  qc.setQueryData<ConversationDTO>(queryKeys.conversation(id), (c) => (c ? patch(c) : c));
  qc.setQueryData<ConversationsData>(queryKeys.conversations, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((p) => ({ ...p, items: p.items.map((c) => (c.id === id ? patch(c) : c)) })),
        }
      : data,
  );
}

export function findConversation(qc: QueryClient, id: string): ConversationDTO | undefined {
  const direct = qc.getQueryData<ConversationDTO>(queryKeys.conversation(id));
  if (direct) return direct;
  const list = qc.getQueryData<ConversationsData>(queryKeys.conversations);
  for (const page of list?.pages ?? []) {
    const found = page.items.find((c) => c.id === id);
    if (found) return found;
  }
  return undefined;
}

export function allConversations(qc: QueryClient): ConversationDTO[] {
  return qc.getQueryData<ConversationsData>(queryKeys.conversations)?.pages.flatMap((p) => p.items) ?? [];
}
