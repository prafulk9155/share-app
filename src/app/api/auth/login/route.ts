import { parseJson, publicRoute } from "@/lib/api/handler";
import { loginSchema } from "@/lib/validation/auth";
import { authService } from "@/services/auth.service";

export const POST = publicRoute(async ({ req, ip, userAgent, session }) => {
  const input = await parseJson(req, loginSchema);
  const result = await authService.login(input, { ip, userAgent });
  // A fresh token on every login prevents session fixation; drop any previous one.
  const previous = session.token();
  if (previous) await authService.logout(previous);
  session.set(result.token, result.expiresAt);
  return { user: result.user };
});
