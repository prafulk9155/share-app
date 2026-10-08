import { parseJson, protectedRoute } from "@/lib/api/handler";
import { enforceRateLimit } from "@/lib/rate-limit";
import { changePasswordSchema } from "@/lib/validation/auth";
import { authService } from "@/services/auth.service";

export const POST = protectedRoute(async ({ req, userId, sessionId }) => {
  await enforceRateLimit("login", `password-change:${userId}`, "Too many attempts. Try again later.");
  const { currentPassword, newPassword } = await parseJson(req, changePasswordSchema);
  await authService.changePassword(userId, sessionId, currentPassword, newPassword);
  return { changed: true };
});
