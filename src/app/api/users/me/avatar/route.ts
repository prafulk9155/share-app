import { protectedRoute } from "@/lib/api/handler";
import { readMultipartFile } from "@/lib/api/multipart";
import { enforceRateLimit } from "@/lib/rate-limit";
import { userService } from "@/services/user.service";

const AVATAR_MAX_BYTES = 8 * 1024 * 1024;

export const POST = protectedRoute(async ({ req, userId }) => {
  await enforceRateLimit("upload", userId, "You're uploading too quickly. Try again shortly.");
  const upload = await readMultipartFile(req, AVATAR_MAX_BYTES);
  return { user: await userService.updateAvatar(userId, upload.buffer, upload.name) };
});

export const DELETE = protectedRoute(async ({ userId }) => ({ user: await userService.removeAvatar(userId) }));
