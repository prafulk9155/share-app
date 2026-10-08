import { Types } from "mongoose";
import { MESSAGE_EDIT_WINDOW_MS, MESSAGES_PAGE_SIZE } from "@/lib/constants";
import { decodeCursor, encodeCursor } from "@/lib/cursor";
import { ConflictError, ForbiddenError, isDuplicateKeyError, NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { realtime } from "@/lib/socket/emitter";
import type { SendMessageInput } from "@/lib/validation/message";
import type { MessageAttachment, ReplyPreview } from "@/models/Message";
import { blockRepository } from "@/repositories/block.repository";
import { conversationRepository, type ConversationRecord } from "@/repositories/conversation.repository";
import { fileRepository } from "@/repositories/file.repository";
import { messageRepository, type MessageRecord } from "@/repositories/message.repository";
import { notificationRepository } from "@/repositories/notification.repository";
import { userRepository } from "@/repositories/user.repository";
import type { MessageDTO, MessageType, Paginated } from "@/types";
import type { E2EEEnvelope } from "@/types/e2ee";
import type { MessageDeletedEvent } from "@/types/socket";
import { conversationService, otherParticipantId } from "./conversation.service";
import { fileService } from "./file.service";
import { notificationService } from "./notification.service";
import { toMessageDTO } from "./serializers";

const oid = (id: string | Types.ObjectId) => (typeof id === "string" ? new Types.ObjectId(id) : id);

/** Plain-text stand-ins the server can show without reading the message. */
function encryptedPreview(type: MessageType): string {
  return type === "image" ? "🔒 Photo" : type === "file" ? "🔒 File" : "🔒 Encrypted message";
}

/** The envelope must be addressed with both participants' current keys. */
function assertEnvelopeKeys(
  envelope: E2EEEnvelope,
  sender: { e2ee?: { keyId: string } | null },
  recipient: { username: string; e2ee?: { keyId: string } | null },
) {
  if (!sender.e2ee) throw new ForbiddenError("Set up end-to-end encryption to send messages", "E2EE_NOT_SET_UP");
  if (!recipient.e2ee) {
    throw new ConflictError(`@${recipient.username} hasn't set up end-to-end encryption yet`, "E2EE_RECIPIENT_NOT_READY");
  }
  if (envelope.sk !== sender.e2ee.keyId || envelope.rk !== recipient.e2ee.keyId) {
    throw new ConflictError("Encryption keys changed — refresh and try again", "E2EE_KEY_CHANGED");
  }
}

async function assertCanWrite(conversation: ConversationRecord, userId: string): Promise<string> {
  const otherId = otherParticipantId(conversation, userId);
  const relation = await blockRepository.relation(userId, otherId);
  if (relation.blockedByMe) throw new ForbiddenError("You blocked this user. Unblock them to send messages.", "BLOCKED");
  if (relation.blockedMe) throw new ForbiddenError("You can't send messages in this conversation", "BLOCKED");
  return otherId;
}

export const messageService = {
  /**
   * Persists a message and only then fans it out. Flow:
   * validate → authorize (membership, blocks, privacy) → persist →
   * update conversation → emit message:new / conversation:updated / notification:new.
   * Retries with the same clientId return the original message (idempotent).
   */
  async send(senderId: string, input: SendMessageInput): Promise<MessageDTO> {
    const sender = oid(senderId);
    const duplicate = await messageRepository.findBySenderClientId(sender, input.clientId);
    if (duplicate) return toMessageDTO(duplicate);

    const conversation = await conversationService.requireParticipant(input.conversationId, senderId);
    const recipientId = await assertCanWrite(conversation, senderId);
    conversationService.assertAccepted(conversation);
    const [senderUser, recipient] = await Promise.all([userRepository.findById(senderId), userRepository.findById(recipientId)]);
    if (!senderUser || !recipient) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    assertEnvelopeKeys(input.e2ee, senderUser, recipient);

    // Attachments must be the sender's own pending, encrypted uploads to this conversation.
    const fileIds = [...new Set(input.attachmentIds)].map(oid);
    let attachments: MessageAttachment[] = [];
    if (fileIds.length > 0) {
      const files = await fileRepository.findAttachable(fileIds, sender, conversation._id);
      if (files.length !== fileIds.length) {
        throw new ValidationError("One or more attachments are invalid or were already sent", undefined, "FILE_NOT_FOUND");
      }
      if (files.some((f) => !f.encrypted)) {
        throw new ValidationError("Attachments must be end-to-end encrypted", undefined, "E2EE_REQUIRED");
      }
      const byId = new Map(files.map((f) => [f._id.toString(), f]));
      attachments = fileIds.map((id) => {
        const file = byId.get(id.toString())!;
        return {
          fileId: file._id,
          originalName: file.originalName,
          mimeType: file.mimeType,
          size: file.size,
          kind: file.kind,
          width: null,
          height: null,
          hasThumbnail: false,
          encrypted: true,
        };
      });
    }
    // Names, types and dimensions live inside the encrypted payload; this is only a listing hint.
    const type: MessageType = input.kind;

    let replyPreview: ReplyPreview | null = null;
    let replyTo: Types.ObjectId | null = null;
    if (input.replyToId) {
      const original = await messageRepository.findById(input.replyToId);
      if (!original || !original.conversationId.equals(conversation._id) || original.deletedAt) {
        throw new ValidationError("The message you're replying to is no longer available", undefined, "MESSAGE_NOT_FOUND");
      }
      replyTo = original._id;
      // The quoted snippet travels inside the encrypted payload.
      replyPreview = { senderId: original.senderId, type: original.type, content: "" };
    }

    let message: MessageRecord;
    try {
      message = await messageRepository.create({
        conversationId: conversation._id,
        senderId: sender,
        recipientId: oid(recipientId),
        clientId: input.clientId,
        type,
        content: "",
        e2ee: input.e2ee,
        e2eePreview: input.e2eePreview,
        attachments,
        replyTo,
        replyPreview,
        status: "sent",
        deliveredAt: null,
        readAt: null,
        editedAt: null,
        deletedAt: null,
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        const existing = await messageRepository.findBySenderClientId(sender, input.clientId);
        if (existing) return toMessageDTO(existing);
      }
      throw err;
    }

    await fileRepository.markAttached(fileIds, message._id);
    const preview = encryptedPreview(type);
    const updated = await conversationRepository.applyNewMessage(
      conversation._id,
      { messageId: message._id, senderId: sender, type, preview, deleted: false, e2ee: input.e2eePreview, createdAt: message.createdAt },
      recipientId,
    );

    const dto = toMessageDTO(message);
    realtime.toUsers([senderId, recipientId], "message:new", { message: dto });
    if (updated) await conversationService.emitUpdate(updated);
    await notificationService
      .notifyNewMessage({
        recipientId: oid(recipientId),
        sender: senderUser,
        conversationId: conversation._id,
        messageId: message._id,
        preview,
        e2ee: input.e2eePreview,
      })
      .catch((err) => logger.error({ err, messageId: dto.id }, "notification failed"));

    logger.debug({ event: "message.sent", messageId: dto.id, conversationId: dto.conversationId, type }, "message sent");
    return dto;
  },

  /** Recipient acknowledges receipt; senders see ✓✓. */
  async markDelivered(userId: string, messageIds: string[]): Promise<number> {
    const me = oid(userId);
    const candidates = await messageRepository.findSentToRecipient([...new Set(messageIds)].map(oid), me);
    return this.applyDelivered(userId, candidates);
  },

  /** On connect, everything that arrived while the user was offline is now delivered. */
  async markPendingDelivered(userId: string): Promise<number> {
    const pending = await messageRepository.findUndeliveredForRecipient(oid(userId), 500);
    return this.applyDelivered(userId, pending);
  },

  async applyDelivered(
    userId: string,
    messages: Pick<MessageRecord, "_id" | "conversationId" | "senderId">[],
  ): Promise<number> {
    if (messages.length === 0) return 0;
    const at = new Date();
    const updated = await messageRepository.markDelivered(
      messages.map((m) => m._id),
      oid(userId),
      at,
    );
    const groups = new Map<string, { senderId: string; ids: string[]; conversationId: Types.ObjectId }>();
    for (const m of messages) {
      const key = m.conversationId.toString();
      const group = groups.get(key) ?? { senderId: m.senderId.toString(), ids: [], conversationId: m.conversationId };
      group.ids.push(m._id.toString());
      groups.set(key, group);
    }
    await conversationRepository.markDelivered(
      [...groups.values()].map((g) => g.conversationId),
      userId,
      at,
    );
    for (const [conversationId, group] of groups) {
      realtime.toUser(group.senderId, "message:delivered", {
        conversationId,
        messageIds: group.ids,
        deliveredAt: at.toISOString(),
      });
    }
    return updated;
  },

  /** Marks the conversation read for `userId` and tells the sender (✓✓ read). */
  async markConversationRead(userId: string, conversationId: string): Promise<number> {
    const conversation = await conversationService.requireParticipant(conversationId, userId);
    const at = new Date();
    const updatedCount = await messageRepository.markReadUpTo(conversation._id, oid(userId), at, at);
    const updated = await conversationRepository.markRead(conversation._id, userId, at);
    await notificationRepository.markConversationRead(userId, conversation._id);

    const otherId = otherParticipantId(conversation, userId);
    if (updatedCount > 0) {
      const relation = await blockRepository.relation(userId, otherId);
      if (!relation.blockedByMe && !relation.blockedMe) {
        realtime.toUser(otherId, "message:read", {
          conversationId,
          readerId: userId,
          readAt: at.toISOString(),
          upTo: at.toISOString(),
        });
      }
    }
    if (updated) await conversationService.emitUpdate(updated, updatedCount > 0 ? [userId, otherId] : [userId]);
    return updatedCount;
  },

  async markReadByMessage(userId: string, messageId: string): Promise<number> {
    const message = await messageRepository.findById(messageId);
    if (!message) throw new NotFoundError("Message not found", "MESSAGE_NOT_FOUND");
    return this.markConversationRead(userId, message.conversationId.toString());
  },

  async edit(userId: string, messageId: string, input: { e2ee: E2EEEnvelope; e2eePreview: E2EEEnvelope }): Promise<MessageDTO> {
    const message = Types.ObjectId.isValid(messageId) ? await messageRepository.findById(messageId) : null;
    if (!message) throw new NotFoundError("Message not found", "MESSAGE_NOT_FOUND");
    const conversation = await conversationService.requireParticipant(message.conversationId.toString(), userId);
    if (message.senderId.toString() !== userId) throw new ForbiddenError("You can only edit your own messages", "EDIT_NOT_ALLOWED");
    if (message.deletedAt) throw new ForbiddenError("Deleted messages can't be edited", "EDIT_NOT_ALLOWED");
    if (message.type !== "text") throw new ForbiddenError("Only text messages can be edited", "EDIT_NOT_ALLOWED");
    if (Date.now() - new Date(message.createdAt).getTime() > MESSAGE_EDIT_WINDOW_MS) {
      throw new ForbiddenError("This message can no longer be edited", "EDIT_NOT_ALLOWED");
    }
    const otherId = await assertCanWrite(conversation, userId);
    const [sender, recipient] = await Promise.all([userRepository.findById(userId), userRepository.findById(otherId)]);
    if (!sender || !recipient) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    assertEnvelopeKeys(input.e2ee, sender, recipient);
    if (input.e2ee.sk !== input.e2eePreview.sk || input.e2ee.rk !== input.e2eePreview.rk) {
      throw new ValidationError("Envelope keys don't match");
    }

    const updated = await messageRepository.updateEncrypted(message._id, input.e2ee, input.e2eePreview, new Date());
    if (!updated) throw new NotFoundError("Message not found", "MESSAGE_NOT_FOUND");

    const dto = toMessageDTO(updated);
    realtime.toUsers([userId, otherId], "message:updated", { message: dto });
    const conv = await conversationRepository.updateLastMessageIfCurrent(conversation._id, message._id, {
      preview: encryptedPreview(updated.type),
      e2ee: input.e2eePreview,
    });
    if (conv) await conversationService.emitUpdate(conv);
    return dto;
  },

  /** "Delete for everyone": content and attachments are removed, a tombstone remains. */
  async delete(userId: string, messageId: string): Promise<MessageDeletedEvent> {
    const message = Types.ObjectId.isValid(messageId) ? await messageRepository.findById(messageId) : null;
    if (!message) throw new NotFoundError("Message not found", "MESSAGE_NOT_FOUND");
    const conversation = await conversationService.requireParticipant(message.conversationId.toString(), userId);
    if (message.senderId.toString() !== userId) throw new ForbiddenError("You can only delete your own messages", "DELETE_NOT_ALLOWED");

    const payload: MessageDeletedEvent = {
      conversationId: conversation._id.toString(),
      messageId: message._id.toString(),
      deletedAt: (message.deletedAt ?? new Date()).toISOString(),
    };
    if (message.deletedAt) return payload;

    const deletedAt = new Date(payload.deletedAt);
    await messageRepository.softDelete(message._id, deletedAt);
    fileService.deleteAttachments(message.attachments.map((a) => a.fileId));

    const otherId = otherParticipantId(conversation, userId);
    if (message.status !== "read") await conversationRepository.decrementUnread(conversation._id, otherId);
    realtime.toUsers([userId, otherId], "message:deleted", payload);

    const conv =
      (await conversationRepository.updateLastMessageIfCurrent(conversation._id, message._id, { deleted: true, preview: "", e2ee: null })) ??
      (message.status !== "read" ? await conversationRepository.findById(conversation._id) : null);
    if (conv) await conversationService.emitUpdate(conv);
    logger.debug({ event: "message.deleted", messageId: payload.messageId }, "message deleted");
    return payload;
  },

  /** Cursor-paginated history; each page is returned oldest → newest. */
  async list(userId: string, conversationId: string, rawCursor?: string | null, limit = MESSAGES_PAGE_SIZE): Promise<Paginated<MessageDTO>> {
    const conversation = await conversationService.requireParticipant(conversationId, userId);
    const records = await messageRepository.listPage(conversation._id, decodeCursor(rawCursor), limit + 1);
    const page = records.slice(0, limit);
    const oldest = page.at(-1);
    return {
      items: page.reverse().map(toMessageDTO),
      nextCursor: records.length > limit && oldest ? encodeCursor(new Date(oldest.createdAt), oldest._id) : null,
    };
  },

  /** Everything created or changed since `since` — used to resync after a reconnect. */
  async listUpdatedSince(userId: string, conversationId: string, since: Date): Promise<{ items: MessageDTO[]; hasMore: boolean }> {
    const conversation = await conversationService.requireParticipant(conversationId, userId);
    const limit = 200;
    const records = await messageRepository.listUpdatedSince(conversation._id, since, limit + 1);
    return { items: records.slice(0, limit).map(toMessageDTO), hasMore: records.length > limit };
  },
};
