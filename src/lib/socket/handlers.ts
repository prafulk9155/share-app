import type { Socket } from "socket.io";
import type { z } from "zod";
import { AppError, ForbiddenError, toErrorBody, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { enforceRateLimit, getRateLimiter, getRateLimitRule } from "@/lib/rate-limit";
import {
  markDeliveredSchema,
  markReadSchema,
  presenceSetSchema,
  presenceSubscribeSchema,
  sendMessageSchema,
  typingSchema,
} from "@/lib/validation/message";
import {
  screenshareRequestSchema,
  screenshareSignalSchema,
  screenshareStopSchema,
} from "@/lib/validation/screenshare";
import { blockRepository } from "@/repositories/block.repository";
import { conversationRepository } from "@/repositories/conversation.repository";
import { userRepository } from "@/repositories/user.repository";
import { isRequestAccepted } from "@/models/Conversation";
import { isParticipant, otherParticipantId } from "@/services/conversation.service";
import { messageService } from "@/services/message.service";
import { presenceService } from "@/services/presence.service";
import type { Ack, ClientToServerEvents, ServerToClientEvents, SocketData } from "@/types/socket";
import { rooms, type IOServer } from "./emitter";

export type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const MAX_PRESENCE_SUBSCRIPTIONS = 500;
const TYPING_MIN_INTERVAL_MS = 1_000;

function parse<T extends z.ZodType>(schema: T, payload: unknown): z.infer<T> {
  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new ValidationError(result.error.issues[0]?.message ?? "Invalid payload", result.error.issues);
  }
  return result.data;
}

function reply<T>(ack: ((r: Ack<T>) => void) | undefined, response: Ack<T>) {
  if (typeof ack === "function") ack(response);
}

/** Runs a handler and turns its result or error into an acknowledgement. */
function withAck<P, T>(socket: AppSocket, event: string, handler: (payload: P) => Promise<T>) {
  return async (payload: P, ack?: (response: Ack<T>) => void) => {
    try {
      reply(ack, { ok: true, data: await handler(payload) });
    } catch (err) {
      if (!(err instanceof AppError) || err.status >= 500) {
        logger.error({ err, event: `socket.${event}`, userId: socket.data.userId }, "socket handler failed");
      }
      reply(ack, { ok: false, error: toErrorBody(err).error });
    }
  };
}

/**
 * Other participant of an accepted conversation the socket's user belongs to.
 * Cached per socket — acceptance is permanent, so only accepted pairs are cached.
 */
async function peerOf(socket: AppSocket, conversationId: string): Promise<string> {
  const cached = socket.data.conversationPeers.get(conversationId);
  if (cached) return cached;
  const conversation = await conversationRepository.findById(conversationId);
  if (!conversation || !isParticipant(conversation, socket.data.userId)) {
    throw new ForbiddenError("You are not a participant in this conversation", "NOT_A_PARTICIPANT");
  }
  if (!isRequestAccepted(conversation)) throw new ForbiddenError("Chat request not accepted", "REQUEST_NOT_ACCEPTED");
  const peer = otherParticipantId(conversation, socket.data.userId);
  if (socket.data.conversationPeers.size > 500) socket.data.conversationPeers.clear();
  socket.data.conversationPeers.set(conversationId, peer);
  return peer;
}

export function registerHandlers(_io: IOServer, socket: AppSocket): void {
  const { userId } = socket.data;

  socket.on(
    "message:send",
    withAck(socket, "message_send", async (payload) => {
      await enforceRateLimit("message", userId, "You're sending messages too quickly.");
      const input = parse(sendMessageSchema, payload);
      const message = await messageService.send(userId, input);
      return { message };
    }),
  );

  socket.on(
    "message:delivered",
    withAck(socket, "message_delivered", async (payload) => {
      const { messageIds } = parse(markDeliveredSchema, payload);
      return { updated: await messageService.markDelivered(userId, messageIds) };
    }),
  );

  socket.on(
    "message:read",
    withAck(socket, "message_read", async (payload) => {
      const { conversationId } = parse(markReadSchema, payload);
      return { updated: await messageService.markConversationRead(userId, conversationId) };
    }),
  );

  // Typing indicators are ephemeral: relayed, never stored.
  const relayTyping = (event: "typing:start" | "typing:stop") => async (payload: unknown) => {
    try {
      const { conversationId } = parse(typingSchema, payload);
      if (event === "typing:start") {
        const last = socket.data.lastTypingAt.get(conversationId) ?? 0;
        if (Date.now() - last < TYPING_MIN_INTERVAL_MS) return;
        socket.data.lastTypingAt.set(conversationId, Date.now());
        const limit = await getRateLimiter().consume(`typing:${userId}`, getRateLimitRule("typing"));
        if (!limit.allowed) return;
      } else {
        socket.data.lastTypingAt.delete(conversationId);
      }
      const peer = await peerOf(socket, conversationId);
      const relation = await blockRepository.relation(userId, peer);
      if (relation.blockedByMe || relation.blockedMe) return;
      socket.to(rooms.user(peer)).emit(event, { conversationId, userId });
    } catch (err) {
      if (!(err instanceof AppError)) logger.error({ err, event: "socket.typing", userId }, "typing relay failed");
    }
  };
  socket.on("typing:start", relayTyping("typing:start"));
  socket.on("typing:stop", relayTyping("typing:stop"));

  socket.on(
    "presence:subscribe",
    withAck(socket, "presence_subscribe", async (payload) => {
      const { userIds } = parse(presenceSubscribeSchema, payload);
      const wanted = [...new Set(userIds)].filter((id) => id !== userId);
      if (socket.data.presenceSubscriptions.size + wanted.length > MAX_PRESENCE_SUBSCRIPTIONS) {
        throw new ValidationError("Too many presence subscriptions");
      }
      const [users, relations] = await Promise.all([userRepository.findByIds(wanted), blockRepository.relations(userId, wanted)]);
      const visible = users.filter((u) => {
        const relation = relations.get(u._id.toString());
        return !relation?.blockedByMe && !relation?.blockedMe;
      });
      const ids = visible.map((u) => u._id.toString());
      ids.forEach((id) => socket.data.presenceSubscriptions.add(id));
      await socket.join(ids.map(rooms.presence));
      const info = await presenceService.getPresenceInfo(visible);
      return {
        presences: ids.map((id) => ({ userId: id, status: info.get(id)!.status, lastSeenAt: info.get(id)!.lastSeenAt })),
      };
    }),
  );

  socket.on("presence:unsubscribe", async (payload) => {
    const parsed = presenceSubscribeSchema.safeParse(payload);
    if (!parsed.success) return;
    for (const id of parsed.data.userIds) {
      socket.data.presenceSubscriptions.delete(id);
      await socket.leave(rooms.presence(id));
    }
  });

  // Sockets with the feed open get post:new / post:deleted.
  socket.on("feed:subscribe", () => void socket.join(rooms.feed));
  socket.on("feed:unsubscribe", () => void socket.leave(rooms.feed));

  socket.on("presence:set", async (payload) => {
    const parsed = presenceSetSchema.safeParse(payload);
    if (!parsed.success) return;
    const away = parsed.data.status === "away";
    if (socket.data.away === away) return;
    socket.data.away = away;
    await presenceService
      .setAway(userId, socket.id, away)
      .catch((err) => logger.error({ err, event: "socket.presence_set", userId }, "presence update failed"));
  });

  // WebRTC Screen sharing signaling relay
  socket.on(
    "screenshare:request",
    withAck(socket, "screenshare_request", async (payload) => {
      const { conversationId } = parse(screenshareRequestSchema, payload);
      const peer = await peerOf(socket, conversationId);
      const relation = await blockRepository.relation(userId, peer);
      if (relation.blockedByMe || relation.blockedMe) {
        throw new ForbiddenError("Cannot share screen with this user");
      }
      const user = await userRepository.findById(userId);
      socket.to(rooms.user(peer)).emit("screenshare:incoming", {
        conversationId,
        fromUserId: userId,
        fromName: user?.name,
      });
      return { status: "sent" as const };
    }),
  );

  socket.on("screenshare:accept", async (payload) => {
    try {
      const { conversationId } = parse(screenshareRequestSchema, payload);
      const peer = await peerOf(socket, conversationId);
      socket.to(rooms.user(peer)).emit("screenshare:response", { conversationId, accepted: true });
    } catch (err) {
      if (!(err instanceof AppError)) logger.error({ err, event: "socket.screenshare_accept", userId }, "screenshare accept relay failed");
    }
  });

  socket.on("screenshare:reject", async (payload) => {
    try {
      const { conversationId } = parse(screenshareRequestSchema, payload);
      const peer = await peerOf(socket, conversationId);
      socket.to(rooms.user(peer)).emit("screenshare:response", { conversationId, accepted: false });
    } catch (err) {
      if (!(err instanceof AppError)) logger.error({ err, event: "socket.screenshare_reject", userId }, "screenshare reject relay failed");
    }
  });

  socket.on("screenshare:signal", async (payload) => {
    try {
      const { conversationId, signal } = parse(screenshareSignalSchema, payload);
      const peer = await peerOf(socket, conversationId);
      const relation = await blockRepository.relation(userId, peer);
      if (relation.blockedByMe || relation.blockedMe) return;
      socket.to(rooms.user(peer)).emit("screenshare:signal", { conversationId, signal });
    } catch (err) {
      if (!(err instanceof AppError)) logger.error({ err, event: "socket.screenshare_signal", userId }, "screenshare signal relay failed");
    }
  });

  socket.on("screenshare:stop", async (payload) => {
    try {
      const { conversationId } = parse(screenshareStopSchema, payload);
      const peer = await peerOf(socket, conversationId);
      socket.to(rooms.user(peer)).emit("screenshare:stop", { conversationId });
    } catch (err) {
      if (!(err instanceof AppError)) logger.error({ err, event: "socket.screenshare_stop", userId }, "screenshare stop relay failed");
    }
  });
}
