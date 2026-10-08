import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/api/handler";
import { fileService } from "@/services/file.service";

/**
 * GET /api/files/:id/blob — the stored bytes, after the usual access check.
 * Used for end-to-end encrypted files: the browser decrypts them, so they're
 * streamed same-origin (no storage CORS needed) and never rendered inline.
 */
export const GET = protectedRoute<{ id: string }>(async ({ params, userId }) => {
  const { stream, size } = await fileService.openBlob(userId, params.id);
  return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
    headers: {
      "Content-Type": "application/octet-stream",
      ...(size ? { "Content-Length": String(size) } : {}),
      "Content-Disposition": "attachment",
      // Ciphertext for a given file id never changes.
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
