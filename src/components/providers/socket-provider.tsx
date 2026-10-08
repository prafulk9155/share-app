"use client";

import { createContext, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, UNAUTHORIZED_EVENT } from "@/lib/client/api";
import { flushOutbox } from "@/lib/client/outbox";
import { resubscribeAll } from "@/lib/client/presence";
import { resyncAfterReconnect } from "@/lib/client/resync";
import { getSocket, type ClientSocket } from "@/lib/client/socket";

export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "offline";

export const SocketContext = createContext<{ socket: ClientSocket; status: ConnectionStatus } | null>(null);

/**
 * Owns the realtime connection lifecycle. Chat state is never thrown away on
 * disconnect: the UI shows "Reconnecting…", Socket.IO retries with backoff,
 * and on reconnect we resubscribe presence, resync missed messages and flush
 * queued sends.
 */
export function SocketProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [socket] = useState(getSocket);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const disconnectedAt = useRef<number | null>(null);

  useEffect(() => {
    const onConnect = () => {
      setStatus("connected");
      resubscribeAll();
      if (disconnectedAt.current) {
        const since = disconnectedAt.current;
        disconnectedAt.current = null;
        void resyncAfterReconnect(queryClient, since);
      }
      flushOutbox(queryClient);
    };

    const onDisconnect = (reason: string) => {
      disconnectedAt.current ??= Date.now();
      setStatus(navigator.onLine ? "reconnecting" : "offline");
      if (reason === "io server disconnect") {
        // The server closed us deliberately (session revoked or expired?).
        api("/api/auth/me")
          .then(() => socket.connect())
          .catch(() => undefined); // a 401 triggers the global sign-out
      }
    };

    const onConnectError = (err: Error) => {
      if (err.message === "UNAUTHORIZED") {
        window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
        return;
      }
      setStatus(navigator.onLine ? "reconnecting" : "offline");
    };

    const onOffline = () => setStatus("offline");
    const onOnline = () => {
      setStatus(socket.connected ? "connected" : "reconnecting");
      if (!socket.connected) socket.connect();
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    socket.connect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      socket.disconnect();
    };
  }, [queryClient, socket]);

  return <SocketContext value={{ socket, status }}>{children}</SocketContext>;
}
