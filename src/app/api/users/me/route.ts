import { parseJson, protectedRoute } from "@/lib/api/handler";
import { updateProfileSchema } from "@/lib/validation/user";
import { toCurrentUser } from "@/services/serializers";
import { userService } from "@/services/user.service";

export const GET = protectedRoute(async ({ user }) => ({ user: toCurrentUser(user) }));

export const PATCH = protectedRoute(async ({ req, userId }) => {
  const input = await parseJson(req, updateProfileSchema);
  return { user: await userService.updateProfile(userId, input) };
});
