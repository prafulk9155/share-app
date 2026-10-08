import { Schema, model, models, type Model, type Types } from "mongoose";

export interface SessionDoc {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  /** HMAC-SHA256 of the opaque token stored in the HttpOnly cookie. */
  tokenHash: string;
  /** Sliding expiry, extended on activity but never past absoluteExpiresAt. */
  expiresAt: Date;
  absoluteExpiresAt: Date;
  lastUsedAt: Date;
  userAgent?: string | null;
  ip?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const SessionSchema = new Schema<SessionDoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    absoluteExpiresAt: { type: Date, required: true },
    lastUsedAt: { type: Date, required: true },
    userAgent: { type: String, maxlength: 512, default: null },
    ip: { type: String, maxlength: 64, default: null },
  },
  { timestamps: true },
);

SessionSchema.index({ tokenHash: 1 }, { unique: true, name: "token_hash_unique" });
SessionSchema.index({ userId: 1, lastUsedAt: -1 }, { name: "user_sessions" });
// MongoDB removes expired sessions automatically.
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "session_ttl" });

export const SessionModel: Model<SessionDoc> =
  (models.Session as Model<SessionDoc>) ?? model<SessionDoc>("Session", SessionSchema);
