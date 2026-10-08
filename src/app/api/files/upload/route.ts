import { z } from "zod";
import { ok, protectedRoute } from "@/lib/api/handler";
import { readMultipartForm } from "@/lib/api/multipart";
import { getEnv } from "@/lib/config/env";
import { ValidationError } from "@/lib/errors";
import { isObjectId } from "@/lib/validation/common";
import { fileService } from "@/services/file.service";

const fieldsSchema = z.object({
  conversationId: z.string().refine(isObjectId, "conversationId is required"),
  encrypted: z.literal("1", { error: "Files must be end-to-end encrypted" }),
  kind: z.enum(["image", "file"]).default("file"),
});

/**
 * POST /api/files/upload (multipart: file, conversationId, encrypted=1, kind)
 * Stores a browser-encrypted blob; send it by passing its id in `attachmentIds`.
 */
export const POST = protectedRoute(async ({ req, userId }) => {
  // Ciphertext is the file plus a 16-byte authentication tag.
  const { file, fields } = await readMultipartForm(req, getEnv().MAX_FILE_SIZE + 16);
  if (!file) throw new ValidationError("No file was uploaded");
  const parsed = fieldsSchema.safeParse(fields);
  if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid upload", undefined, "E2EE_REQUIRED");
  const stored = await fileService.uploadEncrypted(userId, parsed.data.conversationId, { buffer: file.buffer, kind: parsed.data.kind });
  return ok({ file: stored }, { status: 201 });
});
