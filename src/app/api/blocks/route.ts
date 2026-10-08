import { protectedRoute } from "@/lib/api/handler";
import { blockService } from "@/services/block.service";

export const GET = protectedRoute(async ({ userId }) => ({ blocked: await blockService.listBlocked(userId) }));
