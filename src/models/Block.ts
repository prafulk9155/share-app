import { Schema, model, models, type Model, type Types } from "mongoose";

export interface BlockDoc {
  _id: Types.ObjectId;
  blockerId: Types.ObjectId;
  blockedId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const BlockSchema = new Schema<BlockDoc>(
  {
    blockerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    blockedId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

BlockSchema.index({ blockerId: 1, blockedId: 1 }, { unique: true, name: "blocker_blocked_unique" });
// "Who has blocked me?" lookups for search / messaging checks.
BlockSchema.index({ blockedId: 1, blockerId: 1 }, { name: "blocked_blocker" });

export const BlockModel: Model<BlockDoc> = (models.Block as Model<BlockDoc>) ?? model<BlockDoc>("Block", BlockSchema);
