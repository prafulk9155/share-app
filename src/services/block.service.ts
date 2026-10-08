import { Types } from "mongoose";
import { BadRequestError, NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { realtime, rooms } from "@/lib/socket/emitter";
import { buildParticipantKey } from "@/models/Conversation";
import { blockRepository } from "@/repositories/block.repository";
import { conversationRepository } from "@/repositories/conversation.repository";
import { userRepository } from "@/repositories/user.repository";
import type { BlockedUserDTO } from "@/types";
import { conversationService } from "./conversation.service";
import { toPublicUser } from "./serializers";

/**
 * Blocking is enforced server-side everywhere it matters: search, opening and
 * sending in conversations, typing, presence and profile visibility. The UI
 * only mirrors these rules.
 */
export const blockService = {
  async block(blockerId: string, targetId: string): Promise<void> {
    if (!Types.ObjectId.isValid(targetId)) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    if (blockerId === targetId) throw new BadRequestError("You can't block yourself");
    const target = await userRepository.findById(targetId);
    if (!target) throw new NotFoundError("User not found", "USER_NOT_FOUND");

    await blockRepository.create(blockerId, targetId);
    // Stop live presence in both directions.
    realtime.leaveRoom(targetId, rooms.presence(blockerId));
    realtime.leaveRoom(blockerId, rooms.presence(targetId));

    const conversation = await conversationRepository.findByParticipantKey(buildParticipantKey(blockerId, targetId));
    if (conversation) {
      const conversationId = conversation._id.toString();
      realtime.toUser(targetId, "typing:stop", { conversationId, userId: blockerId });
      realtime.toUser(blockerId, "typing:stop", { conversationId, userId: targetId });
      await conversationService.emitUpdate(conversation, [blockerId, targetId]);
    }
    logger.info({ event: "user.blocked", blockerId, targetId }, "user blocked");
  },

  async unblock(blockerId: string, targetId: string): Promise<void> {
    if (!Types.ObjectId.isValid(targetId)) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    await blockRepository.delete(blockerId, targetId);
    await this.emitConversation(blockerId, targetId);
    logger.info({ event: "user.unblocked", blockerId, targetId }, "user unblocked");
  },

  /** Both sides' conversation views change (read-only banner, composer state). */
  async emitConversation(a: string, b: string): Promise<void> {
    const conversation = await conversationRepository.findByParticipantKey(buildParticipantKey(a, b));
    if (conversation) await conversationService.emitUpdate(conversation, [a, b]);
  },

  async listBlocked(userId: string): Promise<BlockedUserDTO[]> {
    const blocks = await blockRepository.listBlockedBy(userId);
    const users = await userRepository.findByIds(blocks.map((b) => b.blockedId));
    const byId = new Map(users.map((u) => [u._id.toString(), u]));
    return blocks.flatMap((block) => {
      const user = byId.get(block.blockedId.toString());
      return user ? [{ user: toPublicUser(user), blockedAt: new Date(block.createdAt).toISOString() }] : [];
    });
  },
};
