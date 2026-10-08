import { parseJson, protectedRoute } from "@/lib/api/handler";
import { privacySettingsSchema } from "@/lib/validation/user";
import { userService } from "@/services/user.service";

export const PATCH = protectedRoute(async ({ req, userId }) => {
  const input = await parseJson(req, privacySettingsSchema);
  return { user: await userService.updatePrivacy(userId, input) };
});
