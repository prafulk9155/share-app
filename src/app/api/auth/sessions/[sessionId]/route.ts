import { protectedRoute } from "@/lib/api/handler";
import { NotFoundError } from "@/lib/errors";
import { isObjectId } from "@/lib/validation/common";
import { authService } from "@/services/auth.service";

export const DELETE = protectedRoute<{ sessionId: string }>(async ({ params, userId, sessionId, session }) => {
  if (!isObjectId(params.sessionId)) throw new NotFoundError("Session not found", "SESSION_NOT_FOUND");
  await authService.revokeSession(userId, params.sessionId);
  if (params.sessionId === sessionId) session.clear();
  return { revoked: true };
});
