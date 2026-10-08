import { Types } from "mongoose";
import { olderThan, type Cursor } from "@/lib/cursor";
import { isDuplicateKeyError } from "@/lib/errors";
import { NotificationModel, type NotificationDoc, type NotificationType } from "@/models/Notification";
import type { E2EEEnvelope } from "@/types/e2ee";

const oid = (id: string | Types.ObjectId) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export const notificationRepository = {
  /**
   * Upserts the single unread notification for (recipient, conversation),
   * bumping its counter. Retries once if two upserts race on the unique index.
   */
  async upsertMessageNotification(data: {
    recipientId: Types.ObjectId;
    actorId: Types.ObjectId;
    conversationId: Types.ObjectId;
    messageId: Types.ObjectId;
    preview: string;
    e2ee?: E2EEEnvelope | null;
  }): Promise<NotificationDoc | null> {
    const run = () =>
      NotificationModel.findOneAndUpdate(
        { recipientId: data.recipientId, conversationId: data.conversationId, type: "message", read: false },
        {
          $set: { actorId: data.actorId, messageId: data.messageId, preview: data.preview, e2ee: data.e2ee ?? null },
          $inc: { count: 1 },
          $setOnInsert: {
            recipientId: data.recipientId,
            conversationId: data.conversationId,
            type: "message",
            read: false,
            readAt: null,
          },
        },
        // `count` is driven by $inc; schema defaults must not also write it.
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: false },
      )
        .lean<NotificationDoc>()
        .exec();
    try {
      return await run();
    } catch (err) {
      if (isDuplicateKeyError(err)) return run();
      throw err;
    }
  },

  /** One unread notification per (recipient, conversation, type) for non-message events. */
  async upsertEventNotification(data: {
    recipientId: Types.ObjectId;
    actorId: Types.ObjectId;
    conversationId: Types.ObjectId;
    type: Exclude<NotificationType, "message">;
    preview: string;
  }): Promise<NotificationDoc | null> {
    const run = () =>
      NotificationModel.findOneAndUpdate(
        { recipientId: data.recipientId, conversationId: data.conversationId, type: data.type, read: false },
        {
          $set: { actorId: data.actorId, preview: data.preview, count: 1, messageId: null },
          $setOnInsert: { recipientId: data.recipientId, conversationId: data.conversationId, type: data.type, read: false, readAt: null },
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: false },
      )
        .lean<NotificationDoc>()
        .exec();
    try {
      return await run();
    } catch (err) {
      if (isDuplicateKeyError(err)) return run();
      throw err;
    }
  },

  listForUser(userId: string, cursor: Cursor | null, limit: number): Promise<NotificationDoc[]> {
    const filter: Record<string, unknown> = { recipientId: oid(userId) };
    if (cursor) Object.assign(filter, olderThan("updatedAt", cursor));
    return NotificationModel.find(filter).sort({ updatedAt: -1, _id: -1 }).limit(limit).lean<NotificationDoc[]>().exec();
  },

  countUnread(userId: string): Promise<number> {
    return NotificationModel.countDocuments({ recipientId: oid(userId), read: false }).exec();
  },

  async markAllRead(userId: string): Promise<void> {
    await NotificationModel.updateMany({ recipientId: oid(userId), read: false }, { $set: { read: true, readAt: new Date() } }).exec();
  },

  async markConversationRead(userId: string, conversationId: Types.ObjectId): Promise<void> {
    await NotificationModel.updateMany(
      { recipientId: oid(userId), conversationId, read: false },
      { $set: { read: true, readAt: new Date() } },
    ).exec();
  },
};
