import { protectedRoute } from "@/lib/api/handler";
import { messageService } from "@/services/message.service";

/** POST /api/conversations/:id/read — marks every incoming message as read. */
export const POST = protectedRoute<{ id: string }>(async ({ params, userId }) => ({
  updated: await messageService.markConversationRead(userId, params.id),
}));
