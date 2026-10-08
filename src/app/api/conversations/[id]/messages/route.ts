import { z } from "zod";
import { parseQuery, protectedRoute } from "@/lib/api/handler";
import { MESSAGES_PAGE_SIZE } from "@/lib/constants";
import { cursorSchema, limitSchema } from "@/lib/validation/common";
import { messageService } from "@/services/message.service";

const querySchema = z.object({
  cursor: cursorSchema,
  limit: limitSchema(100, MESSAGES_PAGE_SIZE),
  /** ISO timestamp: return messages created or changed after it (reconnect resync). */
  updatedSince: z.iso.datetime({ offset: true }).optional(),
});

/**
 * GET /api/conversations/:id/messages?cursor=…   older history (newest page first)
 * GET /api/conversations/:id/messages?updatedSince=…   changes since a point in time
 */
export const GET = protectedRoute<{ id: string }>(async ({ req, params, userId }) => {
  const query = parseQuery(req, querySchema);
  if (query.updatedSince) {
    return messageService.listUpdatedSince(userId, params.id, new Date(query.updatedSince));
  }
  return messageService.list(userId, params.id, query.cursor, query.limit);
});
