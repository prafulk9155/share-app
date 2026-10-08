import { z } from "zod";
import { parseJson, publicRoute } from "@/lib/api/handler";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authService } from "@/services/auth.service";
import { toCurrentUser } from "@/services/serializers";

const schema = z.object({ token: z.string().min(20).max(200) });

/** POST /api/auth/verify-email { token } — the link from the verification email. */
export const POST = publicRoute(async ({ req, ip }) => {
  await enforceRateLimit("passwordReset", `verify:${ip}`, "Too many attempts. Try again later.");
  const { token } = await parseJson(req, schema);
  const user = await authService.verifyEmail(token);
  return { user: toCurrentUser(user) };
});
