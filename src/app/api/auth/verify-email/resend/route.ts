import { protectedRoute } from "@/lib/api/handler";
import { authService } from "@/services/auth.service";

/** POST /api/auth/verify-email/resend — emails a fresh verification link to the signed-in user. */
export const POST = protectedRoute(async ({ userId }) => authService.sendEmailVerification(userId));
