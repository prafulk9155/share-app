"use client";

import { TYPING_REMOTE_TTL_MS } from "@/lib/constants";
import type { PresenceInfo } from "@/types";
import { createStore } from "./store";

/** userId → live presence (seeded from API responses, updated by socket events). */
export const presenceStore = createStore<Record<string, PresenceInfo>>({});

export function setPresence(userId: string, info: PresenceInfo) {
  presenceStore.set((prev) => {
    const current = prev[userId];
    if (current && current.status === info.status && current.lastSeenAt === info.lastSeenAt) return prev;
    return { ...prev, [userId]: info };
  });
}

/** Seeds presence from REST data without overwriting fresher socket data. */
export function seedPresence(users: { id: string; presence: PresenceInfo | null }[]) {
  presenceStore.set((prev) => {
    let next = prev;
    for (const user of users) {
      if (!user.presence || prev[user.id]) continue;
      if (next === prev) next = { ...prev };
      next[user.id] = user.presence;
    }
    return next;
  });
}

/** conversationId → { userId → expiresAt } */
export const typingStore = createStore<Record<string, Record<string, number>>>({});

export function setTyping(conversationId: string, userId: string, typing: boolean) {
  typingStore.set((prev) => {
    const conv = { ...(prev[conversationId] ?? {}) };
    if (typing) conv[userId] = Date.now() + TYPING_REMOTE_TTL_MS;
    else if (conv[userId]) delete conv[userId];
    else return prev;
    return { ...prev, [conversationId]: conv };
  });
}

// Drop typing indicators whose "stop" event never arrived (e.g. the peer lost connection).
if (typeof window !== "undefined") {
  window.setInterval(() => {
    const now = Date.now();
    const state = typingStore.get();
    let changed = false;
    const next: typeof state = {};
    for (const [conversationId, users] of Object.entries(state)) {
      const alive = Object.fromEntries(Object.entries(users).filter(([, exp]) => exp > now));
      if (Object.keys(alive).length !== Object.keys(users).length) changed = true;
      next[conversationId] = alive;
    }
    if (changed) typingStore.set(next);
  }, 1500);
}

export interface UploadProgress {
  /** fileLocalId → 0..1 */
  files: Record<string, number>;
  error?: string;
}

/** clientId of an outgoing message → upload progress of its attachments. */
export const uploadStore = createStore<Record<string, UploadProgress>>({});

export function setUploadProgress(clientId: string, fileId: string, fraction: number) {
  uploadStore.set((prev) => ({
    ...prev,
    [clientId]: { ...prev[clientId], files: { ...(prev[clientId]?.files ?? {}), [fileId]: fraction } },
  }));
}

export function clearUpload(clientId: string) {
  uploadStore.set((prev) => {
    if (!prev[clientId]) return prev;
    const next = { ...prev };
    delete next[clientId];
    return next;
  });
}
