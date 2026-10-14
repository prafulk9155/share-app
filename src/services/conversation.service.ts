import { Types } from "mongoose";
import { CONVERSATIONS_PAGE_SIZE } from "@/lib/constants";
import { decodeCursor, encodeCursor } from "@/lib/cursor";
import { BadRequestError, ConflictError, ForbiddenError, isDuplicateKeyError, NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { enforceRateLimit } from "@/lib/rate-limit";
import { realtime } from "@/lib/socket/emitter";
import type { ChatRequestAction } from "@/lib/validation/message";
import { normalizeUsername, USERNAME_PATTERN } from "@/lib/validation/username";
import { buildParticipantKey, isRequestAccepted } from "@/models/Conversation";
import { blockRepository } from "@/repositories/block.repository";
import { conversationRepository, type ConversationRecord } from "@/repositories/conversation.repository";
import { messageRepository } from "@/repositories/message.repository";
import { notificationRepository } from "@/repositories/notification.repository";
import { userRepository, type UserRecord } from "@/repositories/user.repository";
import type { ConversationDTO, MediaItemDTO, Paginated } from "@/types";
import { presenceService } from "./presence.service";
import { toAttachmentDTO, toChatRequestDTO, toConversationDTO, toNotificationDTO, toPublicUser } from "./serializers";

export function otherParticipantId(conversation: Pick<ConversationRecord, "participants">, userId: string): string {
  const other = conversation.participants.find((p) => p.toString() !== userId);
  return (other ?? conversation.participants[0]!).toString();
}

export function isParticipant(conversation: Pick<ConversationRecord, "participants">, userId: string): boolean {
  return conversation.participants.some((p) => p.toString() === userId);
}

export const conversationService = {
  /**
   * Opens the direct conversation with another user, creating it if needed.
   * There is no request/accept step — if the user can be found, the
   * conversation opens immediately.
   */
  async getOrCreateDirect(viewerId: string, target: { username?: string; userId?: string }): Promise<ConversationDTO> {
    let other: UserRecord | null = null;
    if (target.username) {
      const username = normalizeUsername(target.username);
      if (USERNAME_PATTERN.test(username)) other = await userRepository.findByUsername(username);
    } else if (target.userId) {
      other = await userRepository.findById(target.userId);
    }
    if (!other) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    const otherId = other._id.toString();
    if (otherId === viewerId) throw new BadRequestError("You can't start a conversation with yourself", "CANNOT_MESSAGE_SELF");

    const key = buildParticipantKey(viewerId, otherId);
    const existing = await conversationRepository.findByParticipantKey(key);
    if (existing) return this.toDTO(existing, viewerId);

    const relation = await blockRepository.relation(viewerId, otherId);
    // Someone who blocked you, or who locked their profile (not discoverable), is indistinguishable from a missing user to new callers.
    const isLocked = other.privacy?.profileLocked === true || other.privacy?.discoverable === false;
    if (relation.blockedMe || isLocked) {
      throw new NotFoundError("User not found", "USER_NOT_FOUND");
    }
    if (other.privacy?.allowMessagesFrom === "contacts") {
      throw new ForbiddenError(`@${other.username} only accepts messages from people they've chatted with`, "MESSAGING_RESTRICTED");
    }

    let conversation: ConversationRecord | null;
    try {
      conversation = await conversationRepository.upsertDirect(
        key,
        [new Types.ObjectId(viewerId), other._id],
        new Types.ObjectId(viewerId),
      );
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      conversation = await conversationRepository.findByParticipantKey(key);
    }
    if (!conversation) throw new Error("Failed to create conversation");
    logger.info({ event: "conversation.opened", conversationId: conversation._id.toString(), userId: viewerId }, "direct conversation opened");
    return this.toDTO(conversation, viewerId);
  },

  /**
   * First-contact chat requests. A conversation must be accepted before
   * either side can message, upload or show typing.
   *   send    none → pending (or accepts, if the other side already asked)
   *   accept  pending/declined (asked by the other side) → accepted
   *   decline pending (asked by the other side) → declined
   *   cancel  pending (asked by me) → none
   */
  async handleRequest(viewerId: string, conversationId: string, action: ChatRequestAction): Promise<ConversationDTO> {
    const conversation = await this.requireParticipant(conversationId, viewerId);
    const otherId = otherParticipantId(conversation, viewerId);
    const relation = await blockRepository.relation(viewerId, otherId);
    if (relation.blockedByMe || relation.blockedMe) throw new ForbiddenError("You can't chat with this user", "BLOCKED");

    const state = toChatRequestDTO(conversation, viewerId);
    const me = new Types.ObjectId(viewerId);
    const other = new Types.ObjectId(otherId);
    const now = new Date();
    const theyAsked = (state.status === "pending" || state.status === "declined") && !state.requestedByMe;

    // If the other side already asked, "send" means "yes, let's chat".
    const effective: ChatRequestAction = action === "send" && theyAsked ? "accept" : action;
    let updated: ConversationRecord | null = null;
    let notify: "request" | "request_accepted" | null = null;

    switch (effective) {
      case "send": {
        if (state.status === "accepted" || (state.status === "pending" && state.requestedByMe)) return this.toDTO(conversation, viewerId);
        if (state.status === "declined") throw new ForbiddenError("This person declined your chat request", "REQUEST_DECLINED");
        const target = await userRepository.findById(otherId);
        if (!target) throw new NotFoundError("User not found", "USER_NOT_FOUND");
        if (target.privacy?.allowMessagesFrom === "contacts") {
          throw new ForbiddenError(`@${target.username} only accepts messages from people they've chatted with`, "MESSAGING_RESTRICTED");
        }
        await enforceRateLimit("chatRequest", viewerId, "You've sent a lot of chat requests. Try again later.");
        updated = await conversationRepository.setRequest(
          conversation._id,
          { $or: [{ request: null }, { request: { $exists: false } }], lastMessageAt: null },
          { status: "pending", requestedBy: me, requestedAt: now, respondedAt: null },
        );
        notify = "request";
        break;
      }
      case "accept": {
        if (state.status === "accepted") return this.toDTO(conversation, viewerId);
        if (!theyAsked) throw new ConflictError("There is no request to accept", "INVALID_REQUEST_STATE");
        updated = await conversationRepository.setRequest(
          conversation._id,
          { "request.status": { $in: ["pending", "declined"] }, "request.requestedBy": other },
          { status: "accepted", requestedBy: other, requestedAt: conversation.request!.requestedAt, respondedAt: now },
        );
        notify = "request_accepted";
        break;
      }
      case "decline": {
        if (!(state.status === "pending" && !state.requestedByMe)) {
          throw new ConflictError("There is no request to decline", "INVALID_REQUEST_STATE");
        }
        updated = await conversationRepository.setRequest(
          conversation._id,
          { "request.status": "pending", "request.requestedBy": other },
          { status: "declined", requestedBy: other, requestedAt: conversation.request!.requestedAt, respondedAt: now },
        );
        break;
      }
      case "cancel": {
        if (!(state.status === "pending" && state.requestedByMe)) {
          throw new ConflictError("There is no request to cancel", "INVALID_REQUEST_STATE");
        }
        updated = await conversationRepository.setRequest(conversation._id, { "request.status": "pending", "request.requestedBy": me }, null);
        break;
      }
    }

    if (!updated) {
      // Lost a race with the other participant — report the current state.
      const current = await conversationRepository.findById(conversation._id);
      return this.toDTO(current ?? conversation, viewerId);
    }

    if (effective !== "send") await notificationRepository.markConversationRead(viewerId, conversation._id);
    await this.emitUpdate(updated);
    if (notify) {
      const actor = await userRepository.findById(viewerId);
      if (actor) {
        const notification = await notificationRepository.upsertEventNotification({
          recipientId: other,
          actorId: actor._id,
          conversationId: conversation._id,
          type: notify,
          preview: notify === "request" ? "wants to chat with you" : "accepted your chat request",
        });
        if (notification) {
          realtime.toUser(otherId, "notification:new", { notification: toNotificationDTO(notification, toPublicUser(actor)) });
        }
      }
    }
    logger.info({ event: `conversation.request_${effective}`, conversationId, userId: viewerId }, "chat request updated");
    return this.toDTO(updated, viewerId);
  },

  /** Throws unless the conversation's chat request has been accepted. */
  assertAccepted(conversation: ConversationRecord): void {
    if (!isRequestAccepted(conversation)) {
      throw new ForbiddenError("You can chat once your request is accepted", "REQUEST_NOT_ACCEPTED");
    }
  },

  /** Loads a conversation and verifies the user belongs to it. */
  async requireParticipant(conversationId: string, userId: string): Promise<ConversationRecord> {
    if (!Types.ObjectId.isValid(conversationId)) throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    const conversation = await conversationRepository.findById(conversationId);
    if (!conversation) throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    if (!isParticipant(conversation, userId)) {
      throw new ForbiddenError("You are not a participant in this conversation", "NOT_A_PARTICIPANT");
    }
    return conversation;
  },

  async get(viewerId: string, conversationId: string): Promise<ConversationDTO> {
    const conversation = await this.requireParticipant(conversationId, viewerId);
    return this.toDTO(conversation, viewerId);
  },

  async list(viewerId: string, rawCursor?: string | null, limit = CONVERSATIONS_PAGE_SIZE): Promise<Paginated<ConversationDTO>> {
    const cursor = decodeCursor(rawCursor);
    const records = await conversationRepository.listForUser(viewerId, cursor, limit + 1);
    const page = records.slice(0, limit);
    const last = page.at(-1);
    return {
      items: await this.toDTOs(page, viewerId),
      nextCursor: records.length > limit && last ? encodeCursor(new Date(last.lastActivityAt), last._id) : null,
    };
  },

  async toDTO(conversation: ConversationRecord, viewerId: string): Promise<ConversationDTO> {
    const [dto] = await this.toDTOs([conversation], viewerId);
    return dto!;
  },

  /** Batch DTO builder: one query each for participants, blocks and presence. */
  async toDTOs(conversations: ConversationRecord[], viewerId: string): Promise<ConversationDTO[]> {
    if (conversations.length === 0) return [];
    const otherIds = conversations.map((c) => otherParticipantId(c, viewerId));
    const [users, relations] = await Promise.all([
      userRepository.findByIds(otherIds),
      blockRepository.relations(viewerId, otherIds),
    ]);
    const usersById = new Map(users.map((u) => [u._id.toString(), u]));
    const presence = await presenceService.getPresenceInfo(users);

    return conversations.flatMap((conversation, index) => {
      const otherId = otherIds[index]!;
      const participant = usersById.get(otherId);
      if (!participant) return [];
      return [
        toConversationDTO({
          conversation,
          viewerId,
          participant,
          participantPresence: presence.get(otherId) ?? null,
          relation: relations.get(otherId) ?? { blockedByMe: false, blockedMe: false },
        }),
      ];
    });
  },

  /** Pushes each participant their own view of the conversation. */
  async emitUpdate(conversation: ConversationRecord, userIds: string[] = conversation.participants.map(String)): Promise<void> {
    await Promise.all(
      userIds.map(async (userId) => {
        const dto = await this.toDTO(conversation, userId);
        realtime.toUser(userId, "conversation:updated", { conversation: dto });
      }),
    );
  },

  async listMedia(
    viewerId: string,
    conversationId: string,
    kind: "image" | "file",
    rawCursor?: string | null,
    limit = 30,
  ): Promise<Paginated<MediaItemDTO>> {
    const conversation = await this.requireParticipant(conversationId, viewerId);
    const cursor = decodeCursor(rawCursor);
    // Mixed messages are typed "file", so images can live in either type.
    const records = await messageRepository.listMedia(conversation._id, kind === "image" ? ["image", "file"] : ["file"], cursor, limit + 1);
    const page = records.slice(0, limit);
    const items = page.flatMap((message) =>
      message.attachments
        .filter((a) => a.kind === kind)
        .map((a) => ({
          ...toAttachmentDTO(a),
          messageId: message._id.toString(),
          senderId: message.senderId.toString(),
          createdAt: new Date(message.createdAt).toISOString(),
        })),
    );
    const last = page.at(-1);
    return {
      items,
      nextCursor: records.length > limit && last ? encodeCursor(new Date(last.createdAt), last._id) : null,
    };
  },
};
