import { protectedRoute } from "@/lib/api/handler";
import { postService } from "@/services/post.service";

export const GET = protectedRoute<{ id: string }>(async ({ params, userId }) => ({ post: await postService.get(userId, params.id) }));

/** DELETE /api/posts/:id — author only. */
export const DELETE = protectedRoute<{ id: string }>(async ({ params, userId }) => {
  await postService.delete(userId, params.id);
  return { deleted: true };
});
