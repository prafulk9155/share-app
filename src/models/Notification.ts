import { Schema, model, models, type Model, type Types } from "mongoose";

/**
 * One unread notification per (recipient, conversation): repeated messages
 * bump `count` instead of creating a document per message.
 */
export type NotificationType = "message" | "request" | "request_accepted";

export interface NotificationDoc {
  _id: Types.ObjectId;
  recipientId: Types.ObjectId;
  type: NotificationType;
  actorId: Types.ObjectId;
  conversationId: Types.ObjectId;
  messageId?: Types.ObjectId | null;
  preview: string;
  count: number;
  read: boolean;
  readAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<NotificationDoc>(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["message", "request", "request_accepted"], required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    messageId: { type: Schema.Types.ObjectId, ref: "Message", default: null },
    preview: { type: String, maxlength: 140, default: "" },
    count: { type: Number, default: 1, min: 1 },
    read: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);

NotificationSchema.index({ recipientId: 1, updatedAt: -1 }, { name: "recipient_recent" });
NotificationSchema.index({ recipientId: 1, read: 1 }, { name: "recipient_unread" });
NotificationSchema.index(
  { recipientId: 1, conversationId: 1, type: 1 },
  { unique: true, partialFilterExpression: { read: false }, name: "one_unread_per_conversation" },
);
// Old notifications expire after 30 days.
NotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30, name: "notification_ttl" });

export const NotificationModel: Model<NotificationDoc> =
  (models.Notification as Model<NotificationDoc>) ?? model<NotificationDoc>("Notification", NotificationSchema);
