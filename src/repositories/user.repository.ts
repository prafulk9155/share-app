import { Types } from "mongoose";
import { UserModel, type UserDoc } from "@/models/User";
import type { PrivacySettings } from "@/types";

export type UserRecord = Omit<
  UserDoc,
  "passwordHash" | "failedLoginAttempts" | "lockUntil" | "passwordReset" | "passwordChangedAt" | "emailVerification"
>;
export type UserWithSecrets = UserDoc;

const oid = (id: string | Types.ObjectId) => (typeof id === "string" ? new Types.ObjectId(id) : id);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const userRepository = {
  async create(data: { name: string; username: string; email: string; passwordHash: string }): Promise<UserRecord> {
    const doc = await UserModel.create(data);
    const { passwordHash: _ph, ...rest } = doc.toObject();
    return rest as UserRecord;
  },

  findById(id: string | Types.ObjectId): Promise<UserRecord | null> {
    return UserModel.findById(oid(id)).lean<UserRecord>().exec();
  },

  findByIds(ids: (string | Types.ObjectId)[]): Promise<UserRecord[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return UserModel.find({ _id: { $in: ids.map(oid) } }).lean<UserRecord[]>().exec();
  },

  findByUsername(username: string): Promise<UserRecord | null> {
    return UserModel.findOne({ username }).lean<UserRecord>().exec();
  },

  findByEmail(email: string): Promise<UserRecord | null> {
    return UserModel.findOne({ email }).lean<UserRecord>().exec();
  },

  async exists(filter: { username?: string; email?: string }): Promise<boolean> {
    const found = await UserModel.exists(filter).exec();
    return found !== null;
  },

  findForLogin(identifier: string): Promise<UserWithSecrets | null> {
    const filter = identifier.includes("@") ? { email: identifier } : { username: identifier };
    return UserModel.findOne(filter)
      .select("+passwordHash +failedLoginAttempts +lockUntil +passwordChangedAt")
      .lean<UserWithSecrets>()
      .exec();
  },

  findByIdWithPassword(id: string): Promise<UserWithSecrets | null> {
    return UserModel.findById(oid(id)).select("+passwordHash").lean<UserWithSecrets>().exec();
  },

  /**
   * Prefix search on the unique username index (anchored regexes on an
   * indexed field are served as an index range scan).
   */
  searchByUsernamePrefix(prefix: string, options: { excludeIds: Types.ObjectId[]; limit: number }): Promise<UserRecord[]> {
    return UserModel.find({
      username: { $regex: `^${escapeRegex(prefix)}` },
      "privacy.discoverable": { $ne: false },
      "privacy.profileLocked": { $ne: true },
      _id: { $nin: options.excludeIds },
    })
      .sort({ username: 1 })
      .limit(options.limit)
      .lean<UserRecord[]>()
      .exec();
  },

  updateProfile(id: string, update: { name?: string; bio?: string | null }): Promise<UserRecord | null> {
    return UserModel.findByIdAndUpdate(oid(id), { $set: update }, { returnDocument: "after", runValidators: true })
      .lean<UserRecord>()
      .exec();
  },

  updatePrivacy(id: string, privacy: Partial<PrivacySettings>): Promise<UserRecord | null> {
    const set: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(privacy)) {
      if (value !== undefined) set[`privacy.${key}`] = value;
    }
    return UserModel.findByIdAndUpdate(oid(id), { $set: set }, { returnDocument: "after", runValidators: true })
      .lean<UserRecord>()
      .exec();
  },

  setAvatar(id: string, avatar: { key: string; version: number } | null): Promise<UserRecord | null> {
    return UserModel.findByIdAndUpdate(oid(id), { $set: { avatar } }, { returnDocument: "after" }).lean<UserRecord>().exec();
  },

  async setLastSeen(id: string, at: Date): Promise<void> {
    await UserModel.updateOne({ _id: oid(id) }, { $set: { lastSeenAt: at } }).exec();
  },

  /** Increments the failure counter and locks the account once it reaches `max`. */
  async recordFailedLogin(id: Types.ObjectId, max: number, lockMs: number): Promise<{ locked: boolean }> {
    const updated = await UserModel.findByIdAndUpdate(
      id,
      { $inc: { failedLoginAttempts: 1 } },
      { returnDocument: "after", projection: { failedLoginAttempts: 1 } },
    )
      .select("+failedLoginAttempts")
      .lean<{ failedLoginAttempts: number }>()
      .exec();
    if (updated && updated.failedLoginAttempts >= max) {
      await UserModel.updateOne(
        { _id: id },
        { $set: { lockUntil: new Date(Date.now() + lockMs), failedLoginAttempts: 0 } },
      ).exec();
      return { locked: true };
    }
    return { locked: false };
  },

  async resetFailedLogins(id: Types.ObjectId): Promise<void> {
    await UserModel.updateOne({ _id: id }, { $set: { failedLoginAttempts: 0, lockUntil: null } }).exec();
  },

  async setPasswordReset(id: Types.ObjectId, tokenHash: string, expiresAt: Date): Promise<void> {
    await UserModel.updateOne({ _id: id }, { $set: { passwordReset: { tokenHash, expiresAt } } }).exec();
  },

  findByResetTokenHash(tokenHash: string): Promise<UserRecord | null> {
    return UserModel.findOne({
      "passwordReset.tokenHash": tokenHash,
      "passwordReset.expiresAt": { $gt: new Date() },
    })
      .lean<UserRecord>()
      .exec();
  },

  async setEmailVerification(id: Types.ObjectId | string, tokenHash: string, expiresAt: Date): Promise<void> {
    await UserModel.updateOne({ _id: oid(id) }, { $set: { emailVerification: { tokenHash, expiresAt } } }).exec();
  },

  findByVerificationTokenHash(tokenHash: string): Promise<UserRecord | null> {
    return UserModel.findOne({
      "emailVerification.tokenHash": tokenHash,
      "emailVerification.expiresAt": { $gt: new Date() },
    })
      .lean<UserRecord>()
      .exec();
  },

  markEmailVerified(id: Types.ObjectId | string): Promise<UserRecord | null> {
    return UserModel.findByIdAndUpdate(
      oid(id),
      { $set: { emailVerifiedAt: new Date(), emailVerification: null } },
      { returnDocument: "after" },
    )
      .lean<UserRecord>()
      .exec();
  },

  async updatePassword(id: Types.ObjectId | string, passwordHash: string): Promise<void> {
    await UserModel.updateOne(
      { _id: oid(id) },
      {
        $set: {
          passwordHash,
          passwordReset: null,
          passwordChangedAt: new Date(),
          failedLoginAttempts: 0,
          lockUntil: null,
        },
      },
    ).exec();
  },
};
