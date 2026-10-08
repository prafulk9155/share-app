import { Types } from "mongoose";
import { olderThan, type Cursor } from "@/lib/cursor";
import { ConversationModel, type ChatRequest, type ConversationDoc, type LastMessageSnapshot } from "@/models/Conversation";

/** Lean conversation: Map fields become plain objects. */
export type ConversationRecord = Omit<ConversationDoc, "unread" | "lastReadAt" | "lastDeliveredAt"> & {
  unread?: Record<string, number>;
  lastReadAt?: Record<string, Date>;
  lastDeliveredAt?: Record<string, Date>;
};

const oid = (id: string | Types.ObjectId) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export const conversationRepository = {
  findById(id: string | Types.ObjectId): Promise<ConversationRecord | null> {
    return ConversationModel.findById(oid(id)).lean<ConversationRecord>().exec();
  },

  findByParticipantKey(participantKey: string): Promise<ConversationRecord | null> {
    return ConversationModel.findOne({ type: "direct", participantKey }).lean<ConversationRecord>().exec();
  },

  findByParticipantKeys(keys: string[]): Promise<ConversationRecord[]> {
    if (keys.length === 0) return Promise.resolve([]);
    return ConversationModel.find({ type: "direct", participantKey: { $in: keys } })
      .lean<ConversationRecord[]>()
      .exec();
  },

  /**
   * Atomic get-or-create keyed by the unique participantKey. Two concurrent
   * calls for the same pair converge on one document (the loser of an insert
   * race gets E11000 and the caller re-reads).
   */
  upsertDirect(participantKey: string, participants: Types.ObjectId[], createdBy: Types.ObjectId): Promise<ConversationRecord | null> {
    const now = new Date();
    return ConversationModel.findOneAndUpdate(
      { type: "direct", participantKey },
      {
        $setOnInsert: {
          type: "direct",
          participantKey,
          participants,
          createdBy,
          lastActivityAt: now,
          lastMessage: null,
          lastMessageAt: null,
          unread: {},
          lastReadAt: {},
          lastDeliveredAt: {},
        },
      },
      { upsert: true, returnDocument: "after" },
    )
      .lean<ConversationRecord>()
      .exec();
  },

  /**
   * A user's conversation list, most recent first. Conversations without
   * messages only show up for the person who opened them — or for both sides
   * once a chat request is pending.
   */
  listForUser(userId: string, cursor: Cursor | null, limit: number): Promise<ConversationRecord[]> {
    const me = oid(userId);
    const filter: Record<string, unknown> = {
      participants: me,
      $and: [
        { $or: [{ lastMessageAt: { $ne: null } }, { createdBy: me }, { "request.status": "pending" }] },
        ...(cursor ? [olderThan("lastActivityAt", cursor)] : []),
      ],
    };
    return ConversationModel.find(filter)
      .sort({ lastActivityAt: -1, _id: -1 })
      .limit(limit)
      .lean<ConversationRecord[]>()
      .exec();
  },

  /** Every conversation the user is in (bounded), e.g. to announce a new encryption key. */
  listAllForUser(userId: string, limit: number): Promise<ConversationRecord[]> {
    return ConversationModel.find({ participants: oid(userId) })
      .sort({ lastActivityAt: -1 })
      .limit(limit)
      .lean<ConversationRecord[]>()
      .exec();
  },

  /** Records a new message: last-message snapshot, activity time and recipient unread count. */
  applyNewMessage(conversationId: Types.ObjectId, snapshot: LastMessageSnapshot, recipientId: string): Promise<ConversationRecord | null> {
    return ConversationModel.findByIdAndUpdate(
      conversationId,
      {
        $set: {
          lastMessage: snapshot,
          lastMessageAt: snapshot.createdAt,
          lastActivityAt: snapshot.createdAt,
        },
        $inc: { [`unread.${recipientId}`]: 1 },
      },
      { returnDocument: "after" },
    )
      .lean<ConversationRecord>()
      .exec();
  },

  /**
   * Compare-and-set on the request state: only applies if `expected` still
   * matches, so concurrent accept/decline/cancel calls can't interleave.
   */
  setRequest(
    conversationId: Types.ObjectId,
    expected: Record<string, unknown>,
    request: ChatRequest | null,
  ): Promise<ConversationRecord | null> {
    return ConversationModel.findOneAndUpdate(
      { _id: conversationId, ...expected },
      { $set: { request, lastActivityAt: new Date() } },
      { returnDocument: "after" },
    )
      .lean<ConversationRecord>()
      .exec();
  },

  markRead(conversationId: Types.ObjectId, userId: string, at: Date): Promise<ConversationRecord | null> {
    return ConversationModel.findByIdAndUpdate(
      conversationId,
      { $set: { [`unread.${userId}`]: 0, [`lastReadAt.${userId}`]: at, [`lastDeliveredAt.${userId}`]: at } },
      { returnDocument: "after" },
    )
      .lean<ConversationRecord>()
      .exec();
  },

  async markDelivered(conversationIds: Types.ObjectId[], userId: string, at: Date): Promise<void> {
    if (conversationIds.length === 0) return;
    await ConversationModel.updateMany(
      { _id: { $in: conversationIds } },
      { $max: { [`lastDeliveredAt.${userId}`]: at } },
    ).exec();
  },

  async decrementUnread(conversationId: Types.ObjectId, userId: string): Promise<void> {
    await ConversationModel.updateOne(
      { _id: conversationId, [`unread.${userId}`]: { $gt: 0 } },
      { $inc: { [`unread.${userId}`]: -1 } },
    ).exec();
  },

  /** Updates the last-message snapshot only if it still refers to `messageId`. */
  updateLastMessageIfCurrent(
    conversationId: Types.ObjectId,
    messageId: Types.ObjectId,
    update: Partial<Pick<LastMessageSnapshot, "preview" | "deleted" | "type" | "e2ee">>,
  ): Promise<ConversationRecord | null> {
    const set: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(update)) set[`lastMessage.${key}`] = value;
    return ConversationModel.findOneAndUpdate(
      { _id: conversationId, "lastMessage.messageId": messageId },
      { $set: set },
      { returnDocument: "after" },
    )
      .lean<ConversationRecord>()
      .exec();
  },
};
