import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { verifyPassword } from "@/lib/auth/password";
import { importPublicKey, keyIdFor } from "@/lib/e2ee/crypto";
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { realtime } from "@/lib/socket/emitter";
import type { WrappedKeyInput } from "@/lib/validation/e2ee";
import type { E2EEIdentity, WrappedKey } from "@/models/User";
import { UserModel } from "@/models/User";
import { conversationRepository } from "@/repositories/conversation.repository";
import { userRepository } from "@/repositories/user.repository";
import type { OwnKeysDTO, PublicKeyDTO, WrappedKeyDTO } from "@/types/e2ee";
import { conversationService } from "./conversation.service";
import { toCurrentUser } from "./serializers";

const MAX_WRAPPED_KEYS = 10;

type KeysDoc = {
  _id: Types.ObjectId;
  e2ee?: E2EEIdentity | null;
  e2eeKeyHistory?: E2EEIdentity[];
  e2eeWrappedKeys?: WrappedKey[];
};

function toWrappedKeyDTO(key: WrappedKey): WrappedKeyDTO {
  return {
    id: key.id,
    type: key.type,
    label: key.label ?? "",
    credentialId: key.credentialId ?? null,
    salt: key.salt,
    iv: key.iv,
    wrapped: key.wrapped,
    iterations: key.iterations ?? null,
    createdAt: new Date(key.createdAt).toISOString(),
  };
}

function toWrappedKey(input: WrappedKeyInput): WrappedKey {
  return {
    id: randomUUID(),
    type: input.type,
    label: input.label || (input.type === "recovery" ? "Recovery code" : "Passkey"),
    credentialId: input.credentialId ?? null,
    salt: input.salt,
    iv: input.iv,
    wrapped: input.wrapped,
    iterations: input.iterations ?? null,
    createdAt: new Date(),
  };
}

/** Rejects anything that isn't a valid P-256 point; the key id is always computed server-side. */
async function identityFor(publicKey: string): Promise<E2EEIdentity> {
  try {
    await importPublicKey(publicKey);
  } catch {
    throw new ValidationError("Invalid public key");
  }
  return { keyId: await keyIdFor(publicKey), publicKey, createdAt: new Date() };
}

function loadKeys(userId: string): Promise<KeysDoc | null> {
  return UserModel.findById(new Types.ObjectId(userId))
    .select("+e2eeWrappedKeys e2ee e2eeKeyHistory")
    .lean<KeysDoc>()
    .exec();
}

/**
 * End-to-end encryption key management. The server stores public keys and
 * wrapped (encrypted) private keys; it never sees a private key, passkey
 * secret or recovery code.
 */
export const e2eeService = {
  async getOwn(userId: string): Promise<OwnKeysDTO | null> {
    const doc = await loadKeys(userId);
    if (!doc?.e2ee) return null;
    return {
      keyId: doc.e2ee.keyId,
      publicKey: doc.e2ee.publicKey,
      createdAt: new Date(doc.e2ee.createdAt).toISOString(),
      wrappedKeys: (doc.e2eeWrappedKeys ?? []).map(toWrappedKeyDTO),
    };
  },

  async setup(userId: string, input: { publicKey: string; wrappedKeys: WrappedKeyInput[] }): Promise<OwnKeysDTO> {
    const identity = await identityFor(input.publicKey);
    const result = await UserModel.updateOne(
      { _id: new Types.ObjectId(userId), $or: [{ e2ee: null }, { e2ee: { $exists: false } }] },
      { $set: { e2ee: identity, e2eeWrappedKeys: input.wrappedKeys.map(toWrappedKey) }, $push: { e2eeKeyHistory: identity } },
    ).exec();
    if (result.matchedCount === 0) {
      throw new ConflictError("Encryption is already set up for this account", "CONFLICT");
    }
    logger.info({ event: "e2ee.setup", userId, keyId: identity.keyId }, "encryption keys created");
    await this.announce(userId);
    return (await this.getOwn(userId))!;
  },

  /** Replaces the key pair (old messages become unreadable to this user). Requires the account password. */
  async reset(userId: string, input: { password: string; publicKey: string; wrappedKeys: WrappedKeyInput[] }): Promise<OwnKeysDTO> {
    const user = await userRepository.findByIdWithPassword(userId);
    if (!user) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    if (!(await verifyPassword(user.passwordHash, input.password))) {
      throw new BadRequestError("Your password is incorrect", "INVALID_CREDENTIALS");
    }
    const identity = await identityFor(input.publicKey);
    await UserModel.updateOne(
      { _id: user._id },
      { $set: { e2ee: identity, e2eeWrappedKeys: input.wrappedKeys.map(toWrappedKey) }, $push: { e2eeKeyHistory: identity } },
    ).exec();
    logger.info({ event: "e2ee.reset", userId, keyId: identity.keyId }, "encryption keys reset");
    await this.announce(userId);
    return (await this.getOwn(userId))!;
  },

  async addWrappedKey(userId: string, input: WrappedKeyInput): Promise<OwnKeysDTO> {
    const doc = await loadKeys(userId);
    if (!doc?.e2ee) throw new ConflictError("Set up encryption first", "E2EE_NOT_SET_UP");
    if ((doc.e2eeWrappedKeys ?? []).length >= MAX_WRAPPED_KEYS) throw new ValidationError("Too many unlock methods");
    if (input.credentialId && doc.e2eeWrappedKeys?.some((k) => k.credentialId === input.credentialId)) {
      throw new ConflictError("This passkey is already added");
    }
    await UserModel.updateOne({ _id: doc._id }, { $push: { e2eeWrappedKeys: toWrappedKey(input) } }).exec();
    return (await this.getOwn(userId))!;
  },

  async removeWrappedKey(userId: string, id: string): Promise<OwnKeysDTO> {
    const doc = await loadKeys(userId);
    const keys = doc?.e2eeWrappedKeys ?? [];
    const target = keys.find((k) => k.id === id);
    if (!target) throw new NotFoundError("Unlock method not found");
    if (target.type === "recovery" && keys.filter((k) => k.type === "recovery").length === 1) {
      throw new ValidationError("You can't remove your only recovery code");
    }
    await UserModel.updateOne({ _id: doc!._id }, { $pull: { e2eeWrappedKeys: { id } } }).exec();
    return (await this.getOwn(userId))!;
  },

  /** Every public key a user has had (old messages need the key they were sent with). */
  async publicKeys(userId: string): Promise<PublicKeyDTO[]> {
    if (!Types.ObjectId.isValid(userId)) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    const doc = await UserModel.findById(userId).select("e2ee e2eeKeyHistory").lean<KeysDoc>().exec();
    if (!doc) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    return (doc.e2eeKeyHistory ?? []).map((k) => ({
      keyId: k.keyId,
      publicKey: k.publicKey,
      createdAt: new Date(k.createdAt).toISOString(),
      current: k.keyId === doc.e2ee?.keyId,
    }));
  },

  /** Pushes the new key to the user's own sessions and to everyone they chat with. */
  async announce(userId: string): Promise<void> {
    const user = await userRepository.findById(userId);
    if (user) realtime.toUser(userId, "user:updated", { user: toCurrentUser(user) });
    const conversations = await conversationRepository.listAllForUser(userId, 500);
    await Promise.all(conversations.map((c) => conversationService.emitUpdate(c)));
  },
};
