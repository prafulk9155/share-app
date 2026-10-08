import { ok, parseJson, protectedRoute } from "@/lib/api/handler";
import { enforceRateLimit } from "@/lib/rate-limit";
import { sendMessageSchema } from "@/lib/validation/message";
import { messageService } from "@/services/message.service";

/**
 * POST /api/messages — HTTP alternative to the `message:send` socket event
 * (same service, same validation and realtime fan-out).
 */
export const POST = protectedRoute(async ({ req, userId }) => {
  await enforceRateLimit("message", userId, "You're sending messages too quickly.");
  const input = await parseJson(req, sendMessageSchema);
  const message = await messageService.send(userId, input);
  return ok({ message }, { status: 201 });
});
