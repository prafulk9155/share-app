import { ok, parseJson, protectedRoute } from "@/lib/api/handler";
import { resetKeysSchema, setupKeysSchema } from "@/lib/validation/e2ee";
import { e2eeService } from "@/services/e2ee.service";

/** GET /api/e2ee/keys — own public key and wrapped private keys (null until set up). */
export const GET = protectedRoute(async ({ userId }) => ({ keys: await e2eeService.getOwn(userId) }));

/** POST /api/e2ee/keys — first-time setup: public key + wrapped private key(s). */
export const POST = protectedRoute(async ({ req, userId }) => {
  const input = await parseJson(req, setupKeysSchema);
  return ok({ keys: await e2eeService.setup(userId, input) }, { status: 201 });
});

/** PUT /api/e2ee/keys — replace the key pair (requires the account password). */
export const PUT = protectedRoute(async ({ req, userId }) => {
  const input = await parseJson(req, resetKeysSchema);
  return { keys: await e2eeService.reset(userId, input) };
});
