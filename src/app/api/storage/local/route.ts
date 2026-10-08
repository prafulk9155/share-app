import { Readable } from "node:stream";
import { connection, type NextRequest } from "next/server";
import { getEnv } from "@/lib/config/env";
import { contentDisposition } from "@/lib/files/validation";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import { LocalFileStorage } from "@/lib/storage/local";

/**
 * Serves objects from the local storage provider. Access is granted by the
 * HMAC-signed, expiring URL produced by LocalFileStorage.generateSignedUrl —
 * the equivalent of an S3 presigned URL.
 */
export async function GET(req: NextRequest): Promise<Response> {
  await connection(); // signed URLs are verified per request, never prerendered
  if (getEnv().STORAGE_PROVIDER !== "local") return new Response("Not found", { status: 404 });
  const signed = LocalFileStorage.verify(req.nextUrl.searchParams);
  if (!signed) return new Response("Link expired or invalid", { status: 403 });

  try {
    const { stream, size } = await getStorage().download(signed.key);
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      headers: {
        "Content-Type": signed.contentType,
        "Content-Length": String(size),
        "Content-Disposition": contentDisposition(signed.disposition, signed.filename),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        // User content can never execute script, even if a type slipped through.
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return new Response("Not found", { status: 404 });
    logger.error({ err, event: "storage.local_read_failed" }, "local storage read failed");
    return new Response("Internal Server Error", { status: 500 });
  }
}
