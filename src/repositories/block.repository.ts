import { Types } from "mongoose";
import { isDuplicateKeyError } from "@/lib/errors";
import { BlockModel, type BlockDoc } from "@/models/Block";

const oid = (id: string | Types.ObjectId) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export interface BlockRelation {
  /** The viewer blocked the other user. */
  blockedByMe: boolean;
  /** The other user blocked the viewer. */
  blockedMe: boolean;
}

export const blockRepository = {
  async create(blockerId: string, blockedId: string): Promise<void> {
    try {
      await BlockModel.create({ blockerId: oid(blockerId), blockedId: oid(blockedId) });
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err; // already blocked — idempotent
    }
  },

  async delete(blockerId: string, blockedId: string): Promise<boolean> {
    const result = await BlockModel.deleteOne({ blockerId: oid(blockerId), blockedId: oid(blockedId) }).exec();
    return result.deletedCount > 0;
  },

  async relation(viewerId: string | Types.ObjectId, otherId: string | Types.ObjectId): Promise<BlockRelation> {
    const a = oid(viewerId);
    const b = oid(otherId);
    const blocks = await BlockModel.find({
      $or: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
      ],
    })
      .select({ blockerId: 1 })
      .lean<Pick<BlockDoc, "blockerId">[]>()
      .exec();
    return {
      blockedByMe: blocks.some((x) => x.blockerId.equals(a)),
      blockedMe: blocks.some((x) => x.blockerId.equals(b)),
    };
  },

  /** Block relations between the viewer and many users in one query. */
  async relations(viewerId: string, otherIds: (string | Types.ObjectId)[]): Promise<Map<string, BlockRelation>> {
    const result = new Map<string, BlockRelation>();
    if (otherIds.length === 0) return result;
    const me = oid(viewerId);
    const others = otherIds.map(oid);
    const blocks = await BlockModel.find({
      $or: [
        { blockerId: me, blockedId: { $in: others } },
        { blockedId: me, blockerId: { $in: others } },
      ],
    })
      .select({ blockerId: 1, blockedId: 1 })
      .lean<Pick<BlockDoc, "blockerId" | "blockedId">[]>()
      .exec();
    for (const id of others) result.set(id.toString(), { blockedByMe: false, blockedMe: false });
    for (const block of blocks) {
      if (block.blockerId.equals(me)) result.get(block.blockedId.toString())!.blockedByMe = true;
      else result.get(block.blockerId.toString())!.blockedMe = true;
    }
    return result;
  },

  /** Ids of users who have blocked `userId` (to hide them from search). */
  async blockerIdsOf(userId: string): Promise<Types.ObjectId[]> {
    const blocks = await BlockModel.find({ blockedId: oid(userId) })
      .select({ blockerId: 1 })
      .limit(10_000)
      .lean<Pick<BlockDoc, "blockerId">[]>()
      .exec();
    return blocks.map((b) => b.blockerId);
  },

  listBlockedBy(userId: string): Promise<BlockDoc[]> {
    return BlockModel.find({ blockerId: oid(userId) }).sort({ createdAt: -1 }).limit(500).lean<BlockDoc[]>().exec();
  },
};
