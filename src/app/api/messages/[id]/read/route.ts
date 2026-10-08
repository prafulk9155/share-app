import { protectedRoute } from "@/lib/api/handler";
import { messageService } from "@/services/message.service";

/** POST /api/messages/:id/read — marks the message's conversation as read up to now. */
export const POST = protectedRoute<{ id: string }>(async ({ params, userId }) => ({
  updated: await messageService.markReadByMessage(userId, params.id),
}));
