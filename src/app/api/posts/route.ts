import { z } from "zod";
import { ok, parseJson, parseQuery, protectedRoute } from "@/lib/api/handler";
import { readMultipartForm } from "@/lib/api/multipart";
import { cursorSchema, limitSchema } from "@/lib/validation/common";
import { POST_MAX_LENGTH } from "@/models/Post";
import { postService } from "@/services/post.service";

const querySchema = z.object({ cursor: cursorSchema, limit: limitSchema(50, 20) });
const jsonSchema = z.object({ content: z.string().max(POST_MAX_LENGTH) });

/** GET /api/posts — the feed, newest first. */
export const GET = protectedRoute(async ({ req, userId }) => {
  const { cursor, limit } = parseQuery(req, querySchema);
  return postService.feed(userId, cursor, limit);
});

/**
 * POST /api/posts — JSON { content } or multipart (content + optional "image").
 * Requires a verified email (403 EMAIL_NOT_VERIFIED otherwise).
 */
export const POST = protectedRoute(async ({ req, userId }) => {
  if (req.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    const { file, fields } = await readMultipartForm(req, 10 * 1024 * 1024, "image");
    const content = (fields.content ?? "").slice(0, POST_MAX_LENGTH + 1);
    return ok({ post: await postService.create(userId, { content, image: file }) }, { status: 201 });
  }
  const { content } = await parseJson(req, jsonSchema);
  return ok({ post: await postService.create(userId, { content }) }, { status: 201 });
});
