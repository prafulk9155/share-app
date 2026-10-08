import { parseJson, publicRoute } from "@/lib/api/handler";
import { forgotPasswordSchema } from "@/lib/validation/auth";
import { authService } from "@/services/auth.service";

export const POST = publicRoute(async ({ req, ip, userAgent }) => {
  const { email } = await parseJson(req, forgotPasswordSchema);
  await authService.requestPasswordReset(email, { ip, userAgent });
  // Identical response whether or not the email is registered.
  return { message: "If an account exists for that email, we've sent a reset link." };
});
