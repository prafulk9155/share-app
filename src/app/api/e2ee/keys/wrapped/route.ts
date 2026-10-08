import { ok, parseJson, protectedRoute } from "@/lib/api/handler";
import { wrappedKeyInputSchema } from "@/lib/validation/e2ee";
import { e2eeService } from "@/services/e2ee.service";

/** POST /api/e2ee/keys/wrapped — add an unlock method (e.g. a passkey on another device). */
export const POST = protectedRoute(async ({ req, userId }) => {
  const input = await parseJson(req, wrappedKeyInputSchema);
  return ok({ keys: await e2eeService.addWrappedKey(userId, input) }, { status: 201 });
});
