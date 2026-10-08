import { Schema, model, models, type Model, type Types } from "mongoose";
import { BIO_MAX_LENGTH, NAME_MAX_LENGTH } from "@/lib/constants";
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from "@/lib/validation/username";
import type { AllowMessagesFrom } from "@/types";

export interface E2EEIdentity {
  keyId: string;
  publicKey: string;
  createdAt: Date;
}

export interface WrappedKey {
  id: string;
  type: "passkey" | "recovery";
  label: string;
  credentialId?: string | null;
  salt: string;
  iv: string;
  wrapped: string;
  iterations?: number | null;
  createdAt: Date;
}

export interface UserDoc {
  _id: Types.ObjectId;
  name: string;
  /** Normalized (lowercase) — uniqueness is enforced by a unique index. */
  username: string;
  email: string;
  passwordHash: string;
  avatar?: { key: string; version: number } | null;
  bio?: string | null;
  privacy: {
    discoverable: boolean;
    allowMessagesFrom: AllowMessagesFrom;
    showOnlineStatus: boolean;
  };
  lastSeenAt?: Date | null;
  failedLoginAttempts: number;
  lockUntil?: Date | null;
  passwordReset?: { tokenHash: string; expiresAt: Date } | null;
  passwordChangedAt?: Date | null;
  /** Set once the user follows the link sent to their email address. */
  emailVerifiedAt?: Date | null;
  emailVerification?: { tokenHash: string; expiresAt: Date } | null;
  /** Current end-to-end encryption identity (public half only). */
  e2ee?: E2EEIdentity | null;
  /** Every identity public key the user has had, so old messages stay decryptable for the other side. */
  e2eeKeyHistory?: E2EEIdentity[];
  /** Private key copies, each encrypted in the browser with a passkey- or recovery-derived key. */
  e2eeWrappedKeys?: WrappedKey[];
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<UserDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: NAME_MAX_LENGTH },
    username: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: USERNAME_MIN_LENGTH,
      maxlength: USERNAME_MAX_LENGTH,
      match: /^[a-z0-9_]+$/,
    },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    avatar: {
      type: new Schema({ key: { type: String, required: true }, version: { type: Number, required: true } }, { _id: false }),
      default: null,
    },
    bio: { type: String, trim: true, maxlength: BIO_MAX_LENGTH, default: null },
    privacy: {
      discoverable: { type: Boolean, default: true },
      allowMessagesFrom: { type: String, enum: ["everyone", "contacts"], default: "everyone" },
      showOnlineStatus: { type: Boolean, default: true },
    },
    lastSeenAt: { type: Date, default: null },
    failedLoginAttempts: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, default: null, select: false },
    passwordReset: {
      type: new Schema({ tokenHash: String, expiresAt: Date }, { _id: false }),
      default: null,
      select: false,
    },
    passwordChangedAt: { type: Date, default: null, select: false },
    emailVerifiedAt: { type: Date, default: null },
    e2ee: {
      type: new Schema({ keyId: String, publicKey: String, createdAt: Date }, { _id: false }),
      default: null,
    },
    e2eeKeyHistory: {
      type: [new Schema({ keyId: String, publicKey: String, createdAt: Date }, { _id: false })],
      default: [],
    },
    e2eeWrappedKeys: {
      type: [
        new Schema(
          {
            id: { type: String, required: true },
            type: { type: String, enum: ["passkey", "recovery"], required: true },
            label: { type: String, maxlength: 60, default: "" },
            credentialId: { type: String, default: null },
            salt: { type: String, required: true },
            iv: { type: String, required: true },
            wrapped: { type: String, required: true },
            iterations: { type: Number, default: null },
            createdAt: { type: Date, required: true },
          },
          { _id: false },
        ),
      ],
      default: [],
      select: false,
    },
    emailVerification: {
      type: new Schema({ tokenHash: String, expiresAt: Date }, { _id: false }),
      default: null,
      select: false,
    },
  },
  { timestamps: true },
);

// Case-insensitive uniqueness: values are always stored lowercase, so a plain
// unique index is both the "username" and the "normalized username" index.
UserSchema.index({ username: 1 }, { unique: true, name: "username_unique" });
UserSchema.index({ email: 1 }, { unique: true, name: "email_unique" });
UserSchema.index({ "passwordReset.tokenHash": 1 }, { sparse: true, name: "password_reset_token" });
UserSchema.index({ "emailVerification.tokenHash": 1 }, { sparse: true, name: "email_verification_token" });

export const UserModel: Model<UserDoc> = (models.User as Model<UserDoc>) ?? model<UserDoc>("User", UserSchema);
