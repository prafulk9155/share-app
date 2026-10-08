import { z } from "zod";
import { parseQuery, protectedRoute } from "@/lib/api/handler";
import { CONVERSATIONS_PAGE_SIZE } from "@/lib/constants";
import { cursorSchema, limitSchema } from "@/lib/validation/common";
import { conversationService } from "@/services/conversation.service";

const querySchema = z.object({ cursor: cursorSchema, limit: limitSchema(50, CONVERSATIONS_PAGE_SIZE) });

/** GET /api/conversations — most recent first, cursor-paginated. */
export const GET = protectedRoute(async ({ req, userId }) => {
  const { cursor, limit } = parseQuery(req, querySchema);
  return conversationService.list(userId, cursor, limit);
});
