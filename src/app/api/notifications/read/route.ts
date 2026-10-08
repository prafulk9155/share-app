import { protectedRoute } from "@/lib/api/handler";
import { notificationService } from "@/services/notification.service";

export const POST = protectedRoute(async ({ userId }) => {
  await notificationService.markAllRead(userId);
  return { read: true };
});
