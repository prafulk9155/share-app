import type { Server as HttpServer } from "node:http";
import { createAdapter } from "@socket.io/redis-adapter";
import { Server } from "socket.io";
import { getClientIp, isAllowedOrigin } from "@/lib/api/request";
import { readSessionCookie } from "@/lib/auth/cookie";
import { getEnv } from "@/lib/config/env";
import { SOCKET_PATH } from "@/lib/constants";
import { connectDB } from "@/lib/db/mongoose";
import { logger } from "@/lib/logger";
import { createRedisClient } from "@/lib/redis";
import { authService } from "@/services/auth.service";
import { messageService } from "@/services/message.service";
import { PRESENCE_HEARTBEAT_MS, presenceService } from "@/services/presence.service";
import { setIO, rooms, type IOServer } from "./emitter";
import { registerHandlers, type AppSocket } from "./handlers";

/**
 * Attaches Socket.IO to the HTTP server.
 *
 * Horizontal scaling: with REDIS_URL set, the Redis adapter relays room
 * broadcasts between instances, and presence / rate limits live in Redis, so
 * any number of instances can sit behind a load balancer (use sticky
 * sessions if the HTTP long-polling transport is enabled).
 */
export async function createSocketServer(httpServer: HttpServer): Promise<IOServer> {
  const env = getEnv();
  const io: IOServer = new Server(httpServer, {
    path: SOCKET_PATH,
    serveClient: false,
    // Other upgrade requests (Next.js HMR in development) share this server.
    destroyUpgrade: false,
    // Socket payloads are small JSON messages; files go over HTTP uploads.
    maxHttpBufferSize: 256 * 1024,
    pingInterval: 25_000,
    pingTimeout: 20_000,
    cors: { origin: new URL(env.NEXT_PUBLIC_APP_URL).origin, credentials: true },
    // Cookies ride along with WebSocket handshakes, so reject foreign origins
    // (cross-site WebSocket hijacking).
    allowRequest: (req, callback) => callback(null, isAllowedOrigin(req.headers.origin, req.headers.host)),
  });

  if (env.REDIS_URL) {
    const pub = createRedisClient("io-pub");
    const sub = createRedisClient("io-sub");
    io.adapter(createAdapter(pub, sub, { key: "pulse:io" }));
    logger.info("socket.io redis adapter enabled");
  }

  io.use(async (socket, next) => {
    try {
      await connectDB();
      const token = readSessionCookie(socket.handshake.headers.cookie);
      const auth = await authService.validateSession(token);
      if (!auth) {
        logger.debug({ event: "socket.auth_rejected", ip: getClientIp(socket.handshake.headers, socket.handshake.address) }, "socket rejected");
        return next(new Error("UNAUTHORIZED"));
      }
      socket.data = {
        userId: auth.user._id.toString(),
        sessionId: auth.session._id.toString(),
        conversationPeers: new Map(),
        lastTypingAt: new Map(),
        presenceSubscriptions: new Set(),
        away: false,
      };
      next();
    } catch (err) {
      logger.error({ err, event: "socket.auth_error" }, "socket authentication failed");
      next(new Error("INTERNAL_ERROR"));
    }
  });

  io.on("connection", (socket: AppSocket) => {
    const { userId, sessionId } = socket.data;
    void socket.join([rooms.user(userId), rooms.session(sessionId)]);
    registerHandlers(io, socket);
    logger.info({ event: "socket.connected", userId, socketId: socket.id, transport: socket.conn.transport.name }, "socket connected");

    presenceService.connect(userId, socket.id).catch((err) => logger.error({ err, userId }, "presence connect failed"));
    // Anything that arrived while this user was offline is now delivered.
    messageService.markPendingDelivered(userId).catch((err) => logger.error({ err, userId }, "delivery sync failed"));

    socket.on("disconnect", (reason) => {
      logger.info({ event: "socket.disconnected", userId, socketId: socket.id, reason }, "socket disconnected");
      presenceService.disconnect(userId, socket.id).catch((err) => logger.error({ err, userId }, "presence disconnect failed"));
    });
  });

  // Server-side heartbeat: refresh presence entries of locally connected sockets.
  const heartbeat = setInterval(() => {
    const entries = [...io.of("/").sockets.values()].map((s) => ({
      userId: s.data.userId,
      socketId: s.id,
      away: s.data.away,
    }));
    presenceService.heartbeat(entries).catch((err) => logger.error({ err }, "presence heartbeat failed"));
  }, PRESENCE_HEARTBEAT_MS);
  heartbeat.unref();
  io.engine.on("close", () => clearInterval(heartbeat));

  setIO(io);
  return io;
}
