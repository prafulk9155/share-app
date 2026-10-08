import { z } from "zod";
import { parseQuery, protectedRoute } from "@/lib/api/handler";
import { cursorSchema, limitSchema } from "@/lib/validation/common";
import { conversationService } from "@/services/conversation.service";

const querySchema = z.object({
  kind: z.enum(["image", "file"]).default("image"),
  cursor: cursorSchema,
  limit: limitSchema(60, 30),
});

/** GET /api/conversations/:id/media?kind=image|file — shared media and files. */
export const GET = protectedRoute<{ id: string }>(async ({ req, params, userId }) => {
  const { kind, cursor, limit } = parseQuery(req, querySchema);
  return conversationService.listMedia(userId, params.id, kind, cursor, limit);
});
