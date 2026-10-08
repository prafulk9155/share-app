import { protectedRoute } from "@/lib/api/handler";
import { e2eeService } from "@/services/e2ee.service";

/** DELETE /api/e2ee/keys/wrapped/:id — remove an unlock method. */
export const DELETE = protectedRoute<{ id: string }>(async ({ params, userId }) => ({
  keys: await e2eeService.removeWrappedKey(userId, params.id),
}));
