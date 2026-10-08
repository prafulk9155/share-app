import { parseJson, protectedRoute } from "@/lib/api/handler";
import { chatRequestActionSchema } from "@/lib/validation/message";
import { conversationService } from "@/services/conversation.service";

/**
 * POST /api/conversations/:id/request { action: "send" | "accept" | "decline" | "cancel" }
 * First-contact chat requests; both participants receive conversation:updated live.
 */
export const POST = protectedRoute<{ id: string }>(async ({ req, params, userId }) => {
  const { action } = await parseJson(req, chatRequestActionSchema);
  return { conversation: await conversationService.handleRequest(userId, params.id, action) };
});
