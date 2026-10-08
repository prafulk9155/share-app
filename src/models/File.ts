import { Schema, model, models, type Model, type Types } from "mongoose";
import type { AttachmentKind } from "@/types";

/**
 * Metadata for an uploaded object. The bytes live in object storage
 * (FileStorageService); MongoDB only stores the key.
 */
export interface FileRecordDoc {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  conversationId: Types.ObjectId;
  messageId?: Types.ObjectId | null;
  storageKey: string;
  thumbnailKey?: string | null;
  originalName: string;
  mimeType: string;
  extension: string;
  size: number;
  kind: AttachmentKind;
  width?: number | null;
  height?: number | null;
  status: "pending" | "attached";
  /** Encrypted in the browser: the server only ever holds ciphertext. */
  encrypted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const FileSchema = new Schema<FileRecordDoc>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    messageId: { type: Schema.Types.ObjectId, ref: "Message", default: null },
    storageKey: { type: String, required: true },
    thumbnailKey: { type: String, default: null },
    originalName: { type: String, required: true, maxlength: 255 },
    mimeType: { type: String, required: true, maxlength: 255 },
    extension: { type: String, required: true, maxlength: 16 },
    size: { type: Number, required: true, min: 0 },
    kind: { type: String, enum: ["image", "file"], required: true },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    status: { type: String, enum: ["pending", "attached"], default: "pending" },
    encrypted: { type: Boolean, default: false },
  },
  { timestamps: true },
);

FileSchema.index({ ownerId: 1, createdAt: -1 }, { name: "owner_recent" });
FileSchema.index({ conversationId: 1, createdAt: -1 }, { name: "conversation_files" });
// Orphan cleanup: pending uploads that were never attached to a message.
FileSchema.index({ status: 1, createdAt: 1 }, { name: "status_created" });

export const FileModel: Model<FileRecordDoc> =
  (models.File as Model<FileRecordDoc>) ?? model<FileRecordDoc>("File", FileSchema);
