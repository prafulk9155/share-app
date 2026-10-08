import { Types } from "mongoose";
import { olderThan, type Cursor } from "@/lib/cursor";
import { MessageModel, type MessageDoc } from "@/models/Message";
import type { E2EEEnvelope } from "@/types/e2ee";

export type MessageRecord = MessageDoc;

const oid = (id: string | Types.ObjectId) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export const messageRepository = {
  async create(data: Omit<MessageDoc, "_id" | "createdAt" | "updatedAt">): Promise<MessageRecord> {
    const doc = await MessageModel.create(data);
    return doc.toObject();
  },

  findById(id: string | Types.ObjectId): Promise<MessageRecord | null> {
    return MessageModel.findById(oid(id)).lean<MessageRecord>().exec();
  },

  findBySenderClientId(senderId: Types.ObjectId, clientId: string): Promise<MessageRecord | null> {
    return MessageModel.findOne({ senderId, clientId }).lean<MessageRecord>().exec();
  },

  /** Newest-first page; the service reverses it for display. */
  listPage(conversationId: Types.ObjectId, cursor: Cursor | null, limit: number): Promise<MessageRecord[]> {
    const filter: Record<string, unknown> = { conversationId };
    if (cursor) Object.assign(filter, olderThan("createdAt", cursor));
    return MessageModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit).lean<MessageRecord[]>().exec();
  },

  /** Messages created or changed after `since` (reconnect resync). */
  listUpdatedSince(conversationId: Types.ObjectId, since: Date, limit: number): Promise<MessageRecord[]> {
    return MessageModel.find({ conversationId, updatedAt: { $gt: since } })
      .sort({ updatedAt: 1 })
      .limit(limit)
      .lean<MessageRecord[]>()
      .exec();
  },

  findUndeliveredForRecipient(recipientId: Types.ObjectId, limit: number): Promise<Pick<MessageRecord, "_id" | "conversationId" | "senderId">[]> {
    return MessageModel.find({ recipientId, status: "sent" })
      .select({ _id: 1, conversationId: 1, senderId: 1 })
      .limit(limit)
      .lean<Pick<MessageRecord, "_id" | "conversationId" | "senderId">[]>()
      .exec();
  },

  findSentToRecipient(ids: Types.ObjectId[], recipientId: Types.ObjectId): Promise<Pick<MessageRecord, "_id" | "conversationId" | "senderId">[]> {
    return MessageModel.find({ _id: { $in: ids }, recipientId, status: "sent" })
      .select({ _id: 1, conversationId: 1, senderId: 1 })
      .lean<Pick<MessageRecord, "_id" | "conversationId" | "senderId">[]>()
      .exec();
  },

  async markDelivered(ids: Types.ObjectId[], recipientId: Types.ObjectId, at: Date): Promise<number> {
    if (ids.length === 0) return 0;
    const result = await MessageModel.updateMany(
      { _id: { $in: ids }, recipientId, status: "sent" },
      { $set: { status: "delivered", deliveredAt: at } },
    ).exec();
    return result.modifiedCount;
  },

  /** Marks every unread incoming message in the conversation as read. */
  async markReadUpTo(conversationId: Types.ObjectId, recipientId: Types.ObjectId, upTo: Date, at: Date): Promise<number> {
    const result = await MessageModel.updateMany(
      { recipientId, status: { $in: ["sent", "delivered"] }, conversationId, createdAt: { $lte: upTo } },
      [
        {
          $set: {
            status: "read",
            readAt: at,
            deliveredAt: { $ifNull: ["$deliveredAt", at] },
          },
        },
      ],
      { updatePipeline: true },
    ).exec();
    return result.modifiedCount;
  },

  updateContent(id: Types.ObjectId, content: string, editedAt: Date): Promise<MessageRecord | null> {
    return MessageModel.findByIdAndUpdate(id, { $set: { content, editedAt } }, { returnDocument: "after" })
      .lean<MessageRecord>()
      .exec();
  },

  updateEncrypted(id: Types.ObjectId, e2ee: E2EEEnvelope, e2eePreview: E2EEEnvelope, editedAt: Date): Promise<MessageRecord | null> {
    return MessageModel.findByIdAndUpdate(id, { $set: { e2ee, e2eePreview, editedAt } }, { returnDocument: "after" })
      .lean<MessageRecord>()
      .exec();
  },

  softDelete(id: Types.ObjectId, deletedAt: Date): Promise<MessageRecord | null> {
    return MessageModel.findByIdAndUpdate(
      id,
      { $set: { deletedAt, content: "", e2ee: null, e2eePreview: null, attachments: [], replyPreview: null } },
      { returnDocument: "after" },
    )
      .lean<MessageRecord>()
      .exec();
  },

  listMedia(conversationId: Types.ObjectId, types: ("image" | "file")[], cursor: Cursor | null, limit: number): Promise<MessageRecord[]> {
    const filter: Record<string, unknown> = { conversationId, type: { $in: types }, deletedAt: null };
    if (cursor) Object.assign(filter, olderThan("createdAt", cursor));
    return MessageModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit).lean<MessageRecord[]>().exec();
  },
};
