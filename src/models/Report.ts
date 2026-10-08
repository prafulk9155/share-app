import { Schema, model, models, type Model, type Types } from "mongoose";
import { REPORT_REASONS } from "@/lib/validation/user";

export interface ReportDoc {
  _id: Types.ObjectId;
  reporterId: Types.ObjectId;
  reportedUserId: Types.ObjectId;
  conversationId?: Types.ObjectId | null;
  messageId?: Types.ObjectId | null;
  reason: (typeof REPORT_REASONS)[number];
  details?: string | null;
  status: "open" | "reviewing" | "resolved" | "dismissed";
  createdAt: Date;
  updatedAt: Date;
}

const ReportSchema = new Schema<ReportDoc>(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reportedUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", default: null },
    messageId: { type: Schema.Types.ObjectId, ref: "Message", default: null },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, maxlength: 1000, default: null },
    status: { type: String, enum: ["open", "reviewing", "resolved", "dismissed"], default: "open" },
  },
  { timestamps: true },
);

ReportSchema.index({ reportedUserId: 1, createdAt: -1 }, { name: "reported_user" });
ReportSchema.index({ status: 1, createdAt: -1 }, { name: "moderation_queue" });
ReportSchema.index({ reporterId: 1, createdAt: -1 }, { name: "reporter_recent" });

export const ReportModel: Model<ReportDoc> =
  (models.Report as Model<ReportDoc>) ?? model<ReportDoc>("Report", ReportSchema);
