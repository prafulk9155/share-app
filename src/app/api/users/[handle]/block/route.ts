import { protectedRoute } from "@/lib/api/handler";
import { blockService } from "@/services/block.service";

/** POST /api/users/:id/block */
export const POST = protectedRoute<{ handle: string }>(async ({ params, userId }) => {
  await blockService.block(userId, params.handle);
  return { blocked: true };
});

/** DELETE /api/users/:id/block */
export const DELETE = protectedRoute<{ handle: string }>(async ({ params, userId }) => {
  await blockService.unblock(userId, params.handle);
  return { blocked: false };
});
