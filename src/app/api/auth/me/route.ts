import { protectedRoute } from "@/lib/api/handler";
import { toCurrentUser } from "@/services/serializers";

export const GET = protectedRoute(async ({ user }) => ({ user: toCurrentUser(user) }));
