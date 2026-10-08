import { protectedRoute } from "@/lib/api/handler";
import { authService } from "@/services/auth.service";

export const GET = protectedRoute(async ({ userId, sessionId }) => ({
  sessions: await authService.listSessions(userId, sessionId),
}));

/** Sign out everywhere else. */
export const DELETE = protectedRoute(async ({ userId, sessionId }) => ({
  revoked: await authService.revokeOtherSessions(userId, sessionId),
}));
