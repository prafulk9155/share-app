import { randomBytes } from "node:crypto";
import { Types } from "mongoose";
import { getEnv } from "@/lib/config/env";
import { BadRequestError, NotFoundError, ValidationError } from "@/lib/errors";
import { processAvatar } from "@/lib/files/image";
import { FileValidationError, validateUpload } from "@/lib/files/validation";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import { SEARCH_RESULTS_LIMIT } from "@/lib/constants";
import type { PrivacySettingsInput, UpdateProfileInput } from "@/lib/validation/user";
import { normalizeUsername, USERNAME_PATTERN, USERNAME_PROBLEM_MESSAGES, validateUsername } from "@/lib/validation/username";
import { buildParticipantKey } from "@/models/Conversation";
import { blockRepository } from "@/repositories/block.repository";
import { conversationRepository } from "@/repositories/conversation.repository";
import { userRepository, type UserRecord } from "@/repositories/user.repository";
import type { CurrentUser, PublicUser } from "@/types";
import { presenceService } from "./presence.service";
import { toCurrentUser, toPublicUser } from "./serializers";

const AVATAR_MAX_BYTES = 8 * 1024 * 1024;

export const userService = {
  async getCurrentUser(userId: string): Promise<CurrentUser> {
    const user = await userRepository.findById(userId);
    if (!user) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    return toCurrentUser(user);
  },

  /** Public profiles with live presence, as `viewerId` is allowed to see them. */
  async toPublicUsers(viewerId: string, users: UserRecord[]): Promise<PublicUser[]> {
    const [relations, presence] = await Promise.all([
      blockRepository.relations(
        viewerId,
        users.map((u) => u._id),
      ),
      presenceService.getPresenceInfo(users),
    ]);
    return users.map((user) => {
      const relation = relations.get(user._id.toString());
      const hidden = relation?.blockedMe || relation?.blockedByMe;
      return toPublicUser(user, {
        presence: hidden ? null : presence.get(user._id.toString()) ?? null,
        restricted: relation?.blockedMe ?? false,
      });
    });
  },

  /**
   * Username lookup: the exact match first, then prefix suggestions.
   * Users who opted out of discovery, or who blocked the viewer, never appear.
   */
  async search(viewerId: string, rawQuery: string): Promise<PublicUser[]> {
    const query = normalizeUsername(rawQuery);
    if (!query || query.length > 30 || !USERNAME_PATTERN.test(query)) return [];

    const blockers = await blockRepository.blockerIdsOf(viewerId);
    const excluded = new Set([viewerId, ...blockers.map((id) => id.toString())]);

    const [exact, prefixMatches] = await Promise.all([
      userRepository.findByUsername(query),
      query.length >= 2
        ? userRepository.searchByUsernamePrefix(query, {
            excludeIds: [new Types.ObjectId(viewerId), ...blockers],
            limit: SEARCH_RESULTS_LIMIT,
          })
        : Promise.resolve([] as UserRecord[]),
    ]);

    const results: UserRecord[] = [];
    if (exact && !excluded.has(exact._id.toString())) {
      const isLocked = exact.privacy?.profileLocked === true || exact.privacy?.discoverable === false;
      const visible = !isLocked || (await this.haveConversation(viewerId, exact._id.toString()));
      if (visible) results.push(exact);
    }
    for (const user of prefixMatches) {
      if (results.length >= SEARCH_RESULTS_LIMIT) break;
      if (!results.some((r) => r._id.equals(user._id))) results.push(user);
    }
    return this.toPublicUsers(viewerId, results);
  },

  async haveConversation(a: string, b: string): Promise<boolean> {
    const conversation = await conversationRepository.findByParticipantKey(buildParticipantKey(a, b));
    return Boolean(conversation);
  },

  async getProfileByUsername(viewerId: string, rawUsername: string): Promise<PublicUser> {
    const username = normalizeUsername(rawUsername);
    const user = USERNAME_PATTERN.test(username) ? await userRepository.findByUsername(username) : null;
    if (!user) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    const isSelf = user._id.toString() === viewerId;
    const isLocked = user.privacy?.profileLocked === true || user.privacy?.discoverable === false;
    if (!isSelf && isLocked && !(await this.haveConversation(viewerId, user._id.toString()))) {
      throw new NotFoundError("User not found", "USER_NOT_FOUND");
    }
    const [profile] = await this.toPublicUsers(viewerId, [user]);
    return profile!;
  },

  async checkUsernameAvailability(rawUsername: string): Promise<{ username: string; available: boolean; reason: string | null }> {
    const username = normalizeUsername(rawUsername);
    const problem = validateUsername(username);
    if (problem) return { username, available: false, reason: USERNAME_PROBLEM_MESSAGES[problem] };
    const taken = await userRepository.exists({ username });
    return { username, available: !taken, reason: taken ? "That username is already taken" : null };
  },

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<CurrentUser> {
    const update: { name?: string; bio?: string | null } = {};
    if (input.name !== undefined) update.name = input.name;
    if (input.bio !== undefined) update.bio = input.bio === "" ? null : input.bio;
    const user = await userRepository.updateProfile(userId, update);
    if (!user) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    return toCurrentUser(user);
  },

  async updatePrivacy(userId: string, input: PrivacySettingsInput): Promise<CurrentUser> {
    const before = await userRepository.findById(userId);
    if (!before) throw new NotFoundError("User not found", "USER_NOT_FOUND");

    const patch: PrivacySettingsInput = { ...input };
    if (patch.profileLocked !== undefined && patch.discoverable === undefined) {
      patch.discoverable = !patch.profileLocked;
    } else if (patch.discoverable !== undefined && patch.profileLocked === undefined) {
      patch.profileLocked = !patch.discoverable;
    }

    const user = await userRepository.updatePrivacy(userId, patch);
    if (!user) throw new NotFoundError("User not found", "USER_NOT_FOUND");

    const wasVisible = before.privacy?.showOnlineStatus !== false;
    const isVisible = user.privacy?.showOnlineStatus !== false;
    if (wasVisible !== isVisible) {
      if (isVisible) {
        const presence = (await presenceService.getPresenceInfo([user])).get(userId)!;
        presenceService.broadcast({ userId, status: presence.status, lastSeenAt: presence.lastSeenAt });
      } else {
        presenceService.broadcast({ userId, status: "offline", lastSeenAt: null });
      }
    }
    return toCurrentUser(user);
  },

  async updateAvatar(userId: string, buffer: Buffer, originalName: string): Promise<CurrentUser> {
    let validated;
    try {
      validated = await validateUpload(buffer, originalName, AVATAR_MAX_BYTES);
    } catch (err) {
      if (err instanceof FileValidationError) throw new ValidationError(err.message, undefined, "UNSUPPORTED_FILE_TYPE");
      throw err;
    }
    if (validated.kind !== "image") throw new ValidationError("Avatar must be a JPEG, PNG, GIF, WebP or AVIF image", undefined, "UNSUPPORTED_FILE_TYPE");

    let processed: Buffer;
    try {
      processed = await processAvatar(buffer);
    } catch {
      throw new BadRequestError("We couldn't read that image", "UNSUPPORTED_FILE_TYPE");
    }

    const previous = await userRepository.findById(userId);
    const key = `avatars/${userId}/${randomBytes(12).toString("hex")}.webp`;
    await getStorage().upload(key, processed, { contentType: "image/webp" });
    const user = await userRepository.setAvatar(userId, { key, version: Date.now() });
    if (!user) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    if (previous?.avatar?.key) {
      getStorage()
        .delete(previous.avatar.key)
        .catch((err) => logger.warn({ err, userId }, "failed to delete previous avatar"));
    }
    return toCurrentUser(user);
  },

  async removeAvatar(userId: string): Promise<CurrentUser> {
    const previous = await userRepository.findById(userId);
    const user = await userRepository.setAvatar(userId, null);
    if (!user) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    if (previous?.avatar?.key) await getStorage().delete(previous.avatar.key).catch(() => undefined);
    return toCurrentUser(user);
  },

  /** Short-lived signed URL for a user's avatar, if the viewer may see it. */
  async getAvatarUrl(viewerId: string, userId: string): Promise<string> {
    const user = await userRepository.findById(userId);
    if (!user?.avatar) throw new NotFoundError("Avatar not found");
    if (userId !== viewerId) {
      const relation = await blockRepository.relation(viewerId, userId);
      if (relation.blockedMe) throw new NotFoundError("Avatar not found");
    }
    return getStorage().generateSignedUrl(user.avatar.key, {
      expiresIn: 60 * 60,
      contentType: "image/webp",
      disposition: "inline",
      filename: `${user.username}.webp`,
    });
  },

  maxUploadSize(): number {
    return getEnv().MAX_FILE_SIZE;
  },
};
