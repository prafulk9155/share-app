import { ok, protectedRoute } from "@/lib/api/handler";
import { readMultipartFile } from "@/lib/api/multipart";
import { getEnv } from "@/lib/config/env";
import { ValidationError } from "@/lib/errors";
import { isObjectId } from "@/lib/validation/common";
import { fileService } from "@/services/file.service";

/**
 * POST /api/files/upload (multipart: file, conversationId)
 * Returns the stored file; send it by passing its id in `attachmentIds`.
 */
export const POST = protectedRoute(async ({ req, userId }) => {
  const upload = await readMultipartFile(req, getEnv().MAX_FILE_SIZE);
  const conversationId = upload.fields.conversationId;
  if (!isObjectId(conversationId)) throw new ValidationError("conversationId is required");
  const file = await fileService.upload(userId, conversationId, { buffer: upload.buffer, name: upload.name });
  return ok({ file }, { status: 201 });
});
