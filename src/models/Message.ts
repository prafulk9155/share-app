import { Schema, model, models, type Model, type Types } from "mongoose";
import { MAX_MESSAGE_LENGTH } from "@/lib/constants";
import type { AttachmentKind, MessageType } from "@/types";
import type { E2EEEnvelope } from "@/types/e2ee";
import { E2EEEnvelopeSchema } from "./e2ee";

export type StoredMessageStatus = "sent" | "delivered" | "read";

export interface MessageAttachment {
  fileId: Types.ObjectId;
  originalName: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  width?: number | null;
  height?: number | null;
  hasThumbnail: boolean;
  /** Opaque client-encrypted blob (end-to-end encrypted message). */
  encrypted?: boolean;
}

export interface ReplyPreview {
  senderId: Types.ObjectId;
  type: MessageType;
  content: string;
}

export interface MessageDoc {
  _id: Types.ObjectId;
  conversationId: Types.ObjectId;
  senderId: Types.ObjectId;
  /** Direct conversations only; group messages would use per-user receipts. */
  recipientId: Types.ObjectId;
  /** Client-generated idempotency key — retries never create duplicates. */
  clientId?: string | null;
  type: MessageType;
  content: string;
  /** End-to-end encrypted body; when set, `content` is empty. */
  e2ee?: E2EEEnvelope | null;
  /** Small encrypted preview for chat lists and notifications. */
  e2eePreview?: E2EEEnvelope | null;
  attachments: MessageAttachment[];
  replyTo?: Types.ObjectId | null;
  replyPreview?: ReplyPreview | null;
  status: StoredMessageStatus;
  deliveredAt?: Date | null;
  readAt?: Date | null;
  editedAt?: Date | null;
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AttachmentSchema = new Schema<MessageAttachment>(
  {
    fileId: { type: Schema.Types.ObjectId, ref: "File", required: true },
    originalName: { type: String, required: true, maxlength: 255 },
    mimeType: { type: String, required: true, maxlength: 255 },
    size: { type: Number, required: true, min: 0 },
    kind: { type: String, enum: ["image", "file"], required: true },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    hasThumbnail: { type: Boolean, default: false },
    encrypted: { type: Boolean, default: false },
  },
  { _id: false },
);

const ReplyPreviewSchema = new Schema<ReplyPreview>(
  {
    senderId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: ["text", "image", "file", "system"], required: true },
    content: { type: String, default: "" },
  },
  { _id: false },
);

const MessageSchema = new Schema<MessageDoc>(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    senderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    clientId: { type: String, default: null },
    type: { type: String, enum: ["text", "image", "file", "system"], required: true },
    content: { type: String, default: "", maxlength: MAX_MESSAGE_LENGTH },
    e2ee: { type: E2EEEnvelopeSchema, default: null },
    e2eePreview: { type: E2EEEnvelopeSchema, default: null },
    attachments: { type: [AttachmentSchema], default: [] },
    replyTo: { type: Schema.Types.ObjectId, ref: "Message", default: null },
    replyPreview: { type: ReplyPreviewSchema, default: null },
    status: { type: String, enum: ["sent", "delivered", "read"], default: "sent" },
    deliveredAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
    editedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// History pagination (cursor = createdAt + _id).
MessageSchema.index({ conversationId: 1, createdAt: -1, _id: -1 }, { name: "conversation_history" });
MessageSchema.index({ senderId: 1, createdAt: -1 }, { name: "sender_recent" });
// Idempotent sends.
MessageSchema.index(
  { senderId: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $type: "string" } }, name: "sender_client_id_unique" },
);
// Delivery / read receipts for a recipient.
MessageSchema.index({ recipientId: 1, status: 1, conversationId: 1 }, { name: "recipient_status" });
// Reconnect resync ("what changed since …").
MessageSchema.index({ conversationId: 1, updatedAt: 1 }, { name: "conversation_updates" });
// Shared media / files panel.
MessageSchema.index({ conversationId: 1, type: 1, createdAt: -1 }, { name: "conversation_media" });

export const MessageModel: Model<MessageDoc> =
  (models.Message as Model<MessageDoc>) ?? model<MessageDoc>("Message", MessageSchema);
