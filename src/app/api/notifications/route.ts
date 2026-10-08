import { z } from "zod";
import { parseQuery, protectedRoute } from "@/lib/api/handler";
import { cursorSchema, limitSchema } from "@/lib/validation/common";
import { notificationService } from "@/services/notification.service";

const querySchema = z.object({ cursor: cursorSchema, limit: limitSchema(50, 20) });

export const GET = protectedRoute(async ({ req, userId }) => {
  const { cursor, limit } = parseQuery(req, querySchema);
  return notificationService.list(userId, cursor, limit);
});
