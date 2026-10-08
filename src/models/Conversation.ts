import { Schema, model, models, type Model, type Types } from "mongoose";
import type { MessageType } from "@/types";
import type { E2EEEnvelope } from "@/types/e2ee";
import { E2EEEnvelopeSchema } from "./e2ee";

export interface LastMessageSnapshot {
  messageId: Types.ObjectId;
  senderId: Types.ObjectId;
  type: MessageType;
  preview: string;
  deleted: boolean;
  /** Encrypted preview (only the two participants can read it). */
  e2ee?: E2EEEnvelope | null;
  createdAt: Date;
}

/**
 * First-contact chat request. Absent on conversations that predate requests:
 * those count as accepted once they have messages.
 */
export interface ChatRequest {
  status: "pending" | "accepted" | "declined";
  requestedBy: Types.ObjectId;
  requestedAt: Date;
  respondedAt?: Date | null;
}

export interface ConversationDoc {
  _id: Types.ObjectId;
  type: "direct";
  participants: Types.ObjectId[];
  /** Sorted "<idA>:<idB>" — guarantees a single direct conversation per pair. */
  participantKey: string;
  createdBy: Types.ObjectId;
  request?: ChatRequest | null;
  lastMessage?: LastMessageSnapshot | null;
  lastMessageAt?: Date | null;
  lastActivityAt: Date;
  /** userId → unread message count */
  unread: Map<string, number>;
  /** userId → last time that user read the conversation */
  lastReadAt: Map<string, Date>;
  /** userId → last time a message was delivered to that user */
  lastDeliveredAt: Map<string, Date>;
  createdAt: Date;
  updatedAt: Date;
}

const LastMessageSchema = new Schema<LastMessageSnapshot>(
  {
    messageId: { type: Schema.Types.ObjectId, required: true },
    senderId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: ["text", "image", "file", "system"], required: true },
    preview: { type: String, default: "" },
    deleted: { type: Boolean, default: false },
    e2ee: { type: E2EEEnvelopeSchema, default: null },
    createdAt: { type: Date, required: true },
  },
  { _id: false },
);

const ChatRequestSchema = new Schema<ChatRequest>(
  {
    status: { type: String, enum: ["pending", "accepted", "declined"], required: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    requestedAt: { type: Date, required: true },
    respondedAt: { type: Date, default: null },
  },
  { _id: false },
);

const ConversationSchema = new Schema<ConversationDoc>(
  {
    type: { type: String, enum: ["direct"], default: "direct", required: true },
    participants: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      validate: [(v: unknown[]) => v.length === 2, "A direct conversation has exactly two participants"],
    },
    participantKey: { type: String, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    request: { type: ChatRequestSchema, default: null },
    lastMessage: { type: LastMessageSchema, default: null },
    lastMessageAt: { type: Date, default: null },
    lastActivityAt: { type: Date, required: true, default: () => new Date() },
    unread: { type: Map, of: Number, default: () => new Map() },
    lastReadAt: { type: Map, of: Date, default: () => new Map() },
    lastDeliveredAt: { type: Map, of: Date, default: () => new Map() },
  },
  { timestamps: true },
);

ConversationSchema.index(
  { participantKey: 1 },
  { unique: true, partialFilterExpression: { type: "direct" }, name: "direct_participant_key_unique" },
);
// Conversation list: "my conversations, most recent first".
ConversationSchema.index({ participants: 1, lastActivityAt: -1, _id: -1 }, { name: "participant_activity" });

export const ConversationModel: Model<ConversationDoc> =
  (models.Conversation as Model<ConversationDoc>) ?? model<ConversationDoc>("Conversation", ConversationSchema);

/** Chatting is allowed once a request is accepted (or for pre-request conversations with history). */
export function isRequestAccepted(conversation: { request?: ChatRequest | null; lastMessageAt?: Date | null }): boolean {
  return conversation.request ? conversation.request.status === "accepted" : Boolean(conversation.lastMessageAt);
}

export function buildParticipantKey(a: string, b: string): string {
  return [a, b].sort().join(":");
}
