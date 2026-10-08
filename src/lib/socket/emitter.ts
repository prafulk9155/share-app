import type { Server } from "socket.io";
import { getSingleton, setSingleton } from "@/lib/global";
import { logger } from "@/lib/logger";
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from "@/types/socket";

export type IOServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

export const rooms = {
  user: (userId: string) => `user:${userId}`,
  session: (sessionId: string) => `session:${sessionId}`,
  presence: (userId: string) => `presence:${userId}`,
  feed: "feed",
};

export function setIO(io: IOServer | null): void {
  setSingleton("io", io);
}

export function getIO(): IOServer | null {
  return getSingleton<IOServer | null>("io") ?? null;
}

let warned = false;
function io(): IOServer | null {
  const server = getIO();
  if (!server && !warned) {
    warned = true;
    logger.warn("Socket.IO server is not running in this process — realtime events are dropped. Start the app with `npm run dev`.");
  }
  return server;
}

type EventArgs<E extends keyof ServerToClientEvents> = Parameters<ServerToClientEvents[E]>;

/**
 * Publishes realtime events. With the Redis adapter installed, room emits
 * reach sockets connected to any instance.
 */
export const realtime = {
  toUser<E extends keyof ServerToClientEvents>(userId: string, event: E, ...args: EventArgs<E>): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (io()?.to(rooms.user(userId)).emit as any)?.(event, ...args);
  },

  toUsers<E extends keyof ServerToClientEvents>(userIds: string[], event: E, ...args: EventArgs<E>): void {
    if (userIds.length === 0) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (io()?.to(userIds.map(rooms.user)).emit as any)?.(event, ...args);
  },

  toRoom<E extends keyof ServerToClientEvents>(room: string, event: E, ...args: EventArgs<E>): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (io()?.to(room).emit as any)?.(event, ...args);
  },

  /** Removes all of a user's sockets (on every instance) from a room. */
  leaveRoom(userId: string, room: string): void {
    io()?.in(rooms.user(userId)).socketsLeave(room);
  },

  /** Forcefully disconnects every socket that belongs to a session. */
  disconnectSession(sessionId: string, reason = "session_revoked"): void {
    const server = io();
    if (!server) return;
    server.to(rooms.session(sessionId)).emit("session:revoked", { reason });
    server.in(rooms.session(sessionId)).disconnectSockets(true);
  },
};
