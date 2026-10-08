import { Types } from "mongoose";
import { FileModel, type FileRecordDoc } from "@/models/File";

export type FileRecord = FileRecordDoc;

const oid = (id: string | Types.ObjectId) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export const fileRepository = {
  async create(data: Omit<FileRecordDoc, "_id" | "createdAt" | "updatedAt">): Promise<FileRecord> {
    const doc = await FileModel.create(data);
    return doc.toObject();
  },

  findById(id: string | Types.ObjectId): Promise<FileRecord | null> {
    return FileModel.findById(oid(id)).lean<FileRecord>().exec();
  },

  findByIds(ids: Types.ObjectId[]): Promise<FileRecord[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return FileModel.find({ _id: { $in: ids } }).lean<FileRecord[]>().exec();
  },

  /** Uploads the sender may attach: their own, to this conversation, not yet used. */
  findAttachable(ids: Types.ObjectId[], ownerId: Types.ObjectId, conversationId: Types.ObjectId): Promise<FileRecord[]> {
    return FileModel.find({ _id: { $in: ids }, ownerId, conversationId, status: "pending" }).lean<FileRecord[]>().exec();
  },

  async markAttached(ids: Types.ObjectId[], messageId: Types.ObjectId): Promise<void> {
    if (ids.length === 0) return;
    await FileModel.updateMany({ _id: { $in: ids }, status: "pending" }, { $set: { status: "attached", messageId } }).exec();
  },

  async deleteByIds(ids: Types.ObjectId[]): Promise<void> {
    if (ids.length === 0) return;
    await FileModel.deleteMany({ _id: { $in: ids } }).exec();
  },

  findOrphans(createdBefore: Date, limit: number): Promise<FileRecord[]> {
    return FileModel.find({ status: "pending", createdAt: { $lt: createdBefore } }).limit(limit).lean<FileRecord[]>().exec();
  },
};
