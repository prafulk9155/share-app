import { parseJson, publicRoute } from "@/lib/api/handler";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resetPasswordSchema } from "@/lib/validation/auth";
import { authService } from "@/services/auth.service";

export const POST = publicRoute(async ({ req, ip, session }) => {
  await enforceRateLimit("passwordReset", `reset:${ip}`, "Too many attempts. Try again later.");
  const { token, password } = await parseJson(req, resetPasswordSchema);
  await authService.resetPassword(token, password);
  // Every session was revoked, including any in this browser.
  session.clear();
  return { reset: true };
});
