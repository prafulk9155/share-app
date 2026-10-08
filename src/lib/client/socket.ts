"use client";

import { io, type Socket } from "socket.io-client";
import { SOCKET_PATH } from "@/lib/constants";
import type { ClientToServerEvents, ServerToClientEvents } from "@/types/socket";

export type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: ClientSocket | null = null;

/**
 * Single shared Socket.IO connection. Authenticated by the HttpOnly session
 * cookie sent with the handshake — no token is ever exposed to JavaScript.
 */
export function getSocket(): ClientSocket {
  if (!socket) {
    const url = process.env.NEXT_PUBLIC_SOCKET_URL;
    const options = {
      path: SOCKET_PATH,
      withCredentials: true,
      autoConnect: false,
      transports: ["websocket", "polling"],
      tryAllTransports: true,
      reconnection: true,
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 8_000,
      randomizationFactor: 0.4,
    };
    socket = (url ? io(url, options) : io(options)) as ClientSocket;
  }
  return socket;
}

export function disconnectSocket(): void {
  socket?.disconnect();
  socket = null;
}
