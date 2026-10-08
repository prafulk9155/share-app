import { z } from "zod";
import { parseQuery, publicRoute } from "@/lib/api/handler";
import { enforceRateLimit } from "@/lib/rate-limit";
import { userService } from "@/services/user.service";

const querySchema = z.object({ username: z.string().min(1).max(64) });

export const GET = publicRoute(async ({ req, ip }) => {
  await enforceRateLimit("search", `username-check:${ip}`);
  const { username } = parseQuery(req, querySchema);
  return userService.checkUsernameAvailability(username);
});
