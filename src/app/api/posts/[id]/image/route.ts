import { protectedRoute, signedRedirect } from "@/lib/api/handler";
import { postService } from "@/services/post.service";

/** GET /api/posts/:id/image[?variant=thumb] — redirects to a short-lived signed URL. */
export const GET = protectedRoute<{ id: string }>(async ({ req, params, userId }) => {
  const variant = req.nextUrl.searchParams.get("variant") === "thumb" ? "thumb" : undefined;
  return signedRedirect(await postService.imageUrl(userId, params.id, variant));
});
