import { Schema, model, models, type Model, type Types } from "mongoose";
import { BIO_MAX_LENGTH, NAME_MAX_LENGTH } from "@/lib/constants";
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from "@/lib/validation/username";
import type { AllowMessagesFrom } from "@/types";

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
    profileLocked?: boolean;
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
      profileLocked: { type: Boolean, default: false },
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
