"use client";

import type { QueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { patchConversation } from "./cache";
import { getSocket } from "./socket";

/** The conversation currently on screen (set by ConversationView). */
let activeConversationId: string | null = null;

export function setActiveConversation(id: string | null) {
  activeConversationId = id;
}

export function getActiveConversation(): string | null {
  return activeConversationId;
}

export function isViewing(conversationId: string): boolean {
  return activeConversationId === conversationId && typeof document !== "undefined" && document.visibilityState === "visible";
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Debounced "I've read this conversation" — over the socket, or HTTP while reconnecting. */
export function markConversationRead(qc: QueryClient, conversationId: string) {
  patchConversation(qc, conversationId, (c) => (c.unreadCount === 0 ? c : { ...c, unreadCount: 0 }));
  const existing = timers.get(conversationId);
  if (existing) clearTimeout(existing);
  timers.set(
    conversationId,
    setTimeout(() => {
      timers.delete(conversationId);
      const socket = getSocket();
      if (socket.connected) socket.emit("message:read", { conversationId });
      else void api(`/api/conversations/${conversationId}/read`, { method: "POST" }).catch(() => undefined);
    }, 250),
  );
}
