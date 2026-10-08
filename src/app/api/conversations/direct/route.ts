import { parseJson, protectedRoute } from "@/lib/api/handler";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createDirectConversationSchema } from "@/lib/validation/message";
import { conversationService } from "@/services/conversation.service";

/**
 * POST /api/conversations/direct { username } | { userId }
 * Get-or-create — no friend request. Returns the existing conversation if
 * one already exists between the two users.
 */
export const POST = protectedRoute(async ({ req, userId }) => {
  await enforceRateLimit("search", `open:${userId}`);
  const target = await parseJson(req, createDirectConversationSchema);
  return { conversation: await conversationService.getOrCreateDirect(userId, target) };
});
