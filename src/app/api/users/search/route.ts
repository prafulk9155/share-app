import { z } from "zod";
import { parseQuery, protectedRoute } from "@/lib/api/handler";
import { enforceRateLimit } from "@/lib/rate-limit";
import { userService } from "@/services/user.service";

const querySchema = z.object({
  username: z.string().max(64).optional(),
  q: z.string().max(64).optional(),
});

/** GET /api/users/search?username=john — exact match first, then prefix suggestions. */
export const GET = protectedRoute(async ({ req, userId, ip }) => {
  await enforceRateLimit("search", `user:${userId}`, "You're searching too quickly. Slow down a little.");
  await enforceRateLimit("search", `ip:${ip}`, "You're searching too quickly. Slow down a little.");
  const { username, q } = parseQuery(req, querySchema);
  return { users: await userService.search(userId, username ?? q ?? "") };
});
