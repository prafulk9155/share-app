import { Types } from "mongoose";
import { olderThan, type Cursor } from "@/lib/cursor";
import { PostModel, type PostDoc } from "@/models/Post";

export type PostRecord = PostDoc;

const oid = (id: string | Types.ObjectId) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export const postRepository = {
  async create(data: Omit<PostDoc, "_id" | "createdAt" | "updatedAt">): Promise<PostRecord> {
    const doc = await PostModel.create(data);
    return doc.toObject();
  },

  findById(id: string | Types.ObjectId): Promise<PostRecord | null> {
    return PostModel.findById(oid(id)).lean<PostRecord>().exec();
  },

  /** Newest-first feed page, skipping authors the viewer must not see. */
  listFeed(cursor: Cursor | null, limit: number, excludeAuthorIds: Types.ObjectId[]): Promise<PostRecord[]> {
    const filter: Record<string, unknown> = {};
    if (excludeAuthorIds.length) filter.authorId = { $nin: excludeAuthorIds };
    if (cursor) Object.assign(filter, olderThan("createdAt", cursor));
    return PostModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit).lean<PostRecord[]>().exec();
  },

  async deleteById(id: Types.ObjectId): Promise<void> {
    await PostModel.deleteOne({ _id: id }).exec();
  },
};
