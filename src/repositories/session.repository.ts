import { Types } from "mongoose";
import { SessionModel, type SessionDoc } from "@/models/Session";

const oid = (id: string | Types.ObjectId) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export const sessionRepository = {
  async create(data: Omit<SessionDoc, "_id" | "createdAt" | "updatedAt">): Promise<SessionDoc> {
    const doc = await SessionModel.create(data);
    return doc.toObject();
  },

  findValidByTokenHash(tokenHash: string): Promise<SessionDoc | null> {
    const now = new Date();
    return SessionModel.findOne({ tokenHash, expiresAt: { $gt: now }, absoluteExpiresAt: { $gt: now } })
      .lean<SessionDoc>()
      .exec();
  },

  async touch(id: Types.ObjectId, lastUsedAt: Date, expiresAt: Date): Promise<void> {
    await SessionModel.updateOne({ _id: id }, { $set: { lastUsedAt, expiresAt } }).exec();
  },

  listForUser(userId: string): Promise<SessionDoc[]> {
    return SessionModel.find({ userId: oid(userId), expiresAt: { $gt: new Date() } })
      .sort({ lastUsedAt: -1 })
      .limit(50)
      .lean<SessionDoc[]>()
      .exec();
  },

  async deleteById(id: Types.ObjectId | string): Promise<void> {
    await SessionModel.deleteOne({ _id: oid(id) }).exec();
  },

  async deleteForUser(userId: string, sessionId: string): Promise<boolean> {
    const result = await SessionModel.deleteOne({ _id: oid(sessionId), userId: oid(userId) }).exec();
    return result.deletedCount > 0;
  },

  /** Deletes all of a user's sessions except `keepSessionId`; returns the removed ids. */
  async deleteAllForUser(userId: string | Types.ObjectId, keepSessionId?: string): Promise<string[]> {
    const filter: Record<string, unknown> = { userId: oid(userId) };
    if (keepSessionId) filter._id = { $ne: oid(keepSessionId) };
    const sessions = await SessionModel.find(filter).select({ _id: 1 }).lean<{ _id: Types.ObjectId }[]>().exec();
    if (sessions.length === 0) return [];
    await SessionModel.deleteMany({ _id: { $in: sessions.map((s) => s._id) } }).exec();
    return sessions.map((s) => s._id.toString());
  },
};
