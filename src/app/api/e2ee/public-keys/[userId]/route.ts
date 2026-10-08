import { protectedRoute } from "@/lib/api/handler";
import { e2eeService } from "@/services/e2ee.service";

/** GET /api/e2ee/public-keys/:userId — a user's public key history. */
export const GET = protectedRoute<{ userId: string }>(async ({ params }) => ({
  keys: await e2eeService.publicKeys(params.userId),
}));
