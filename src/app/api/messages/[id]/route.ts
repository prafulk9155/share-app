import { parseJson, protectedRoute } from "@/lib/api/handler";
import { enforceRateLimit } from "@/lib/rate-limit";
import { editMessageSchema } from "@/lib/validation/message";
import { messageService } from "@/services/message.service";

/** PATCH /api/messages/:id — edit with a new encrypted body (sender only, text messages, within the edit window). */
export const PATCH = protectedRoute<{ id: string }>(async ({ req, params, userId }) => {
  await enforceRateLimit("message", userId, "You're editing too quickly.");
  const envelopes = await parseJson(req, editMessageSchema);
  return { message: await messageService.edit(userId, params.id, envelopes) };
});

/** DELETE /api/messages/:id — delete for everyone (sender only). */
export const DELETE = protectedRoute<{ id: string }>(async ({ params, userId }) => messageService.delete(userId, params.id));
