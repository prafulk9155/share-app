import { protectedRoute } from "@/lib/api/handler";
import { enforceRateLimit } from "@/lib/rate-limit";
import { userService } from "@/services/user.service";

/** GET /api/users/:username — public profile (restricted if the user blocked you). */
export const GET = protectedRoute<{ handle: string }>(async ({ params, userId }) => {
  await enforceRateLimit("search", `user:${userId}`);
  return { user: await userService.getProfileByUsername(userId, decodeURIComponent(params.handle)) };
});
