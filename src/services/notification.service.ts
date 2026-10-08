import type { Types } from "mongoose";
import { decodeCursor, encodeCursor } from "@/lib/cursor";
import { realtime } from "@/lib/socket/emitter";
import { notificationRepository } from "@/repositories/notification.repository";
import { userRepository, type UserRecord } from "@/repositories/user.repository";
import type { NotificationDTO, Paginated } from "@/types";
import type { E2EEEnvelope } from "@/types/e2ee";
import { toNotificationDTO, toPublicUser } from "./serializers";

export const notificationService = {
  /** Records (or bumps) the unread notification and pushes it to the recipient live. */
  async notifyNewMessage(params: {
    recipientId: Types.ObjectId;
    sender: UserRecord;
    conversationId: Types.ObjectId;
    messageId: Types.ObjectId;
    preview: string;
    e2ee?: E2EEEnvelope | null;
  }): Promise<void> {
    const notification = await notificationRepository.upsertMessageNotification({
      recipientId: params.recipientId,
      actorId: params.sender._id,
      conversationId: params.conversationId,
      messageId: params.messageId,
      preview: params.preview.slice(0, 140),
      e2ee: params.e2ee,
    });
    if (!notification) return;
    realtime.toUser(params.recipientId.toString(), "notification:new", {
      notification: toNotificationDTO(notification, toPublicUser(params.sender)),
    });
  },

  async list(userId: string, rawCursor?: string | null, limit = 20): Promise<Paginated<NotificationDTO> & { unreadCount: number }> {
    const cursor = decodeCursor(rawCursor);
    const [records, unreadCount] = await Promise.all([
      notificationRepository.listForUser(userId, cursor, limit + 1),
      notificationRepository.countUnread(userId),
    ]);
    const page = records.slice(0, limit);
    const actors = await userRepository.findByIds([...new Set(page.map((n) => n.actorId.toString()))]);
    const actorsById = new Map(actors.map((a) => [a._id.toString(), a]));
    const items = page.flatMap((n) => {
      const actor = actorsById.get(n.actorId.toString());
      return actor ? [toNotificationDTO(n, toPublicUser(actor))] : [];
    });
    const last = page.at(-1);
    return {
      items,
      unreadCount,
      nextCursor: records.length > limit && last ? encodeCursor(new Date(last.updatedAt), last._id) : null,
    };
  },

  markAllRead(userId: string): Promise<void> {
    return notificationRepository.markAllRead(userId);
  },
};
