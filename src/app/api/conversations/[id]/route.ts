import { protectedRoute } from "@/lib/api/handler";
import { conversationService } from "@/services/conversation.service";

export const GET = protectedRoute<{ id: string }>(async ({ params, userId }) => ({
  conversation: await conversationService.get(userId, params.id),
}));
