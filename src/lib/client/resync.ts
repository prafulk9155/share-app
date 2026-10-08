"use client";

import type { QueryClient } from "@tanstack/react-query";
import type { MessageDTO } from "@/types";
import { api } from "./api";
import { upsertMessage } from "./cache";
import { queryKeys } from "./query-keys";

/**
 * After a reconnect, catch up on anything missed while offline: new messages,
 * edits, deletions and receipt changes (all bump `updatedAt`). Messages are
 * merged by id, so nothing is duplicated.
 */
export async function resyncAfterReconnect(qc: QueryClient, disconnectedAt: number): Promise<void> {
  void qc.invalidateQueries({ queryKey: queryKeys.conversations });
  void qc.invalidateQueries({ queryKey: queryKeys.notifications });

  // Small overlap guards against clock skew between client and server.
  const since = new Date(disconnectedAt - 30_000).toISOString();
  const cached = qc.getQueryCache().findAll({ queryKey: ["messages"] });
  await Promise.all(
    cached.map(async (query) => {
      const conversationId = query.queryKey[1] as string;
      try {
        const result = await api<{ items: MessageDTO[]; hasMore: boolean }>(
          `/api/conversations/${conversationId}/messages?updatedSince=${encodeURIComponent(since)}`,
        );
        if (result.hasMore) {
          await qc.resetQueries({ queryKey: queryKeys.messages(conversationId) });
          return;
        }
        result.items.forEach((message) => upsertMessage(qc, message));
      } catch {
        void qc.invalidateQueries({ queryKey: queryKeys.messages(conversationId) });
      }
    }),
  );
}
