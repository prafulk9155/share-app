import { protectedRoute, signedRedirect } from "@/lib/api/handler";
import { fileService } from "@/services/file.service";

/**
 * GET /api/files/:id[?variant=thumb][&download=1]
 * Authorizes the viewer (conversation participant) and redirects to a
 * short-lived signed URL. Storage keys are never exposed.
 */
export const GET = protectedRoute<{ id: string }>(async ({ req, params, userId }) => {
  const variant = req.nextUrl.searchParams.get("variant") === "thumb" ? "thumb" : undefined;
  const download = req.nextUrl.searchParams.get("download") === "1";
  const url = await fileService.getAccessUrl(userId, params.id, { variant, download });
  return signedRedirect(url);
});

/** DELETE /api/files/:id — remove an upload that hasn't been sent yet. */
export const DELETE = protectedRoute<{ id: string }>(async ({ params, userId }) => {
  await fileService.deletePending(userId, params.id);
  return { deleted: true };
});
