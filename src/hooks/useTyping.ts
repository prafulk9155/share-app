"use client";

import { useCallback, useEffect, useRef } from "react";
import { TYPING_IDLE_MS, TYPING_THROTTLE_MS } from "@/lib/constants";
import { useStore } from "@/lib/client/store";
import { typingStore } from "@/lib/client/stores";
import { useSocket } from "./useSocket";

/**
 * Emits typing:start at most once per throttle window while the user types,
 * and typing:stop after a short idle period, on send, or on unmount.
 * Nothing is persisted — typing is purely ephemeral.
 */
export function useTypingEmitter(conversationId: string) {
  const { socket } = useSocket();
  const typing = useRef(false);
  const lastSent = useRef(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = null;
    if (typing.current) {
      typing.current = false;
      if (socket.connected) socket.emit("typing:stop", { conversationId });
    }
  }, [conversationId, socket]);

  const onType = useCallback(() => {
    const now = Date.now();
    if (!typing.current || now - lastSent.current > TYPING_THROTTLE_MS) {
      if (socket.connected) socket.emit("typing:start", { conversationId });
      typing.current = true;
      lastSent.current = now;
    }
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(stop, TYPING_IDLE_MS);
  }, [conversationId, socket, stop]);

  useEffect(() => stop, [stop]);

  return { onType, stopTyping: stop };
}

/** Whether `userId` is currently typing in the conversation. */
export function useIsTyping(conversationId: string | undefined, userId: string | undefined): boolean {
  return useStore(typingStore, (state) =>
    conversationId && userId ? Boolean(state[conversationId]?.[userId] && state[conversationId]![userId]! > Date.now()) : false,
  );
}
