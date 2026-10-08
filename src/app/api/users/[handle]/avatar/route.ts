import { protectedRoute, signedRedirect } from "@/lib/api/handler";
import { NotFoundError } from "@/lib/errors";
import { isObjectId } from "@/lib/validation/common";
import { userService } from "@/services/user.service";

/** GET /api/users/:id/avatar — redirects to a short-lived signed URL. */
export const GET = protectedRoute<{ handle: string }>(async ({ params, userId }) => {
  if (!isObjectId(params.handle)) throw new NotFoundError("Avatar not found");
  return signedRedirect(await userService.getAvatarUrl(userId, params.handle), 3000);
});
