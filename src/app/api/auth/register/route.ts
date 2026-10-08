import { ok, parseJson, publicRoute } from "@/lib/api/handler";
import { registerSchema } from "@/lib/validation/auth";
import { authService } from "@/services/auth.service";

export const POST = publicRoute(async ({ req, ip, userAgent, session }) => {
  const input = await parseJson(req, registerSchema);
  const result = await authService.register(input, { ip, userAgent });
  session.set(result.token, result.expiresAt);
  return ok({ user: result.user }, { status: 201 });
});
