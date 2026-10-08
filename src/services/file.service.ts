import { randomBytes } from "node:crypto";
import { Types } from "mongoose";
import { getEnv } from "@/lib/config/env";
import { ConflictError, ForbiddenError, NotFoundError, PayloadTooLargeError, ValidationError } from "@/lib/errors";
import { createThumbnail, inspectImage } from "@/lib/files/image";
import { FileValidationError, validateUpload } from "@/lib/files/validation";
import { logger } from "@/lib/logger";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getStorage } from "@/lib/storage";
import { blockRepository } from "@/repositories/block.repository";
import { fileRepository, type FileRecord } from "@/repositories/file.repository";
import type { FileDTO } from "@/types";
import { conversationService, isParticipant, otherParticipantId } from "./conversation.service";
import { toFileDTO } from "./serializers";

const SIGNED_URL_TTL_SECONDS = 60 * 60;
const ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;

function storageKeyBase(conversationId: string): string {
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `conversations/${conversationId}/${now.getUTCFullYear()}/${month}/${randomBytes(16).toString("hex")}`;
}

export const fileService = {
  /**
   * Validates and stores an upload. The file stays "pending" until a message
   * references it; abandoned uploads are swept by cleanupOrphans().
   */
  /**
   * Stores a client-encrypted blob for an end-to-end encrypted message. The
   * server can't inspect encrypted content, so type checks and thumbnails
   * happen in the browser; the server enforces size, ownership and membership.
   */
  async uploadEncrypted(ownerId: string, conversationId: string, file: { buffer: Buffer; kind: "image" | "file" }): Promise<FileDTO> {
    await enforceRateLimit("upload", ownerId, "You're uploading too quickly. Try again shortly.");
    const conversation = await conversationService.requireParticipant(conversationId, ownerId);
    const relation = await blockRepository.relation(ownerId, otherParticipantId(conversation, ownerId));
    if (relation.blockedByMe || relation.blockedMe) throw new ForbiddenError("You can't send files in this conversation", "BLOCKED");
    conversationService.assertAccepted(conversation);
    // AES-GCM adds a 16-byte tag.
    if (file.buffer.length === 0) throw new ValidationError("The file is empty");
    if (file.buffer.length > getEnv().MAX_FILE_SIZE + 16) {
      throw new PayloadTooLargeError(`Files can be at most ${Math.floor(getEnv().MAX_FILE_SIZE / (1024 * 1024))} MB`, "FILE_TOO_LARGE");
    }

    const storageKey = `${storageKeyBase(conversationId)}.bin`;
    try {
      await getStorage().upload(storageKey, file.buffer, { contentType: "application/octet-stream" });
    } catch (err) {
      logger.error({ err, event: "file.upload_failed", size: file.buffer.length }, "storage upload failed");
      throw err;
    }
    const record = await fileRepository.create({
      ownerId: new Types.ObjectId(ownerId),
      conversationId: conversation._id,
      messageId: null,
      storageKey,
      thumbnailKey: null,
      originalName: "encrypted.bin",
      mimeType: "application/octet-stream",
      extension: "bin",
      size: file.buffer.length,
      kind: file.kind,
      width: null,
      height: null,
      status: "pending",
      encrypted: true,
    });
    logger.info({ event: "file.uploaded", fileId: record._id.toString(), size: record.size, encrypted: true }, "file uploaded");
    return toFileDTO(record);
  },

  /** Streams an object's bytes (used for encrypted blobs, which the browser decrypts). */
  async openBlob(viewerId: string, fileId: string): Promise<{ stream: import("node:stream").Readable; size: number }> {
    const file = Types.ObjectId.isValid(fileId) ? await fileRepository.findById(fileId) : null;
    if (!file) throw new NotFoundError("File not found", "FILE_NOT_FOUND");
    await this.assertCanAccess(file, viewerId);
    return getStorage().download(file.storageKey);
  },

  async upload(ownerId: string, conversationId: string, file: { buffer: Buffer; name: string }): Promise<FileDTO> {
    await enforceRateLimit("upload", ownerId, "You're uploading too quickly. Try again shortly.");
    const conversation = await conversationService.requireParticipant(conversationId, ownerId);
    const relation = await blockRepository.relation(ownerId, otherParticipantId(conversation, ownerId));
    if (relation.blockedByMe || relation.blockedMe) throw new ForbiddenError("You can't send files in this conversation", "BLOCKED");
    conversationService.assertAccepted(conversation);

    let validated;
    try {
      validated = await validateUpload(file.buffer, file.name, getEnv().MAX_FILE_SIZE);
    } catch (err) {
      if (err instanceof FileValidationError) {
        if (err.reason === "too_large") throw new PayloadTooLargeError(err.message, "FILE_TOO_LARGE");
        throw new ValidationError(err.message, undefined, "UNSUPPORTED_FILE_TYPE");
      }
      throw err;
    }

    const storage = getStorage();
    const base = storageKeyBase(conversationId);
    const storageKey = `${base}.${validated.extension}`;
    let kind = validated.kind;
    let width: number | null = null;
    let height: number | null = null;
    let thumbnailKey: string | null = null;

    if (kind === "image") {
      const info = await inspectImage(file.buffer);
      if (info) {
        width = info.width;
        height = info.height;
        try {
          const thumb = await createThumbnail(file.buffer);
          thumbnailKey = `${base}.thumb.webp`;
          await storage.upload(thumbnailKey, thumb.data, { contentType: "image/webp" });
        } catch (err) {
          thumbnailKey = null;
          logger.warn({ err, event: "file.thumbnail_failed" }, "thumbnail generation failed");
        }
      } else {
        kind = "file"; // undecodable image: share it as a plain file
      }
    }

    try {
      await storage.upload(storageKey, file.buffer, { contentType: validated.mimeType });
    } catch (err) {
      logger.error({ err, event: "file.upload_failed", size: file.buffer.length }, "storage upload failed");
      if (thumbnailKey) await storage.delete(thumbnailKey).catch(() => undefined);
      throw err;
    }

    const record = await fileRepository.create({
      ownerId: new Types.ObjectId(ownerId),
      conversationId: conversation._id,
      messageId: null,
      storageKey,
      thumbnailKey,
      originalName: validated.safeName,
      mimeType: validated.mimeType,
      extension: validated.extension,
      size: file.buffer.length,
      kind,
      width,
      height,
      status: "pending",
      encrypted: false,
    });
    logger.info(
      { event: "file.uploaded", fileId: record._id.toString(), size: record.size, mimeType: record.mimeType },
      "file uploaded",
    );
    return toFileDTO(record);
  },

  /** Authorizes access and returns a short-lived signed URL for the object. */
  async getAccessUrl(viewerId: string, fileId: string, options: { variant?: "thumb"; download?: boolean }): Promise<string> {
    const file = Types.ObjectId.isValid(fileId) ? await fileRepository.findById(fileId) : null;
    if (!file) throw new NotFoundError("File not found", "FILE_NOT_FOUND");
    await this.assertCanAccess(file, viewerId);

    const useThumb = options.variant === "thumb" && file.thumbnailKey;
    const inline = !options.download && file.kind === "image";
    return getStorage().generateSignedUrl(useThumb ? file.thumbnailKey! : file.storageKey, {
      expiresIn: SIGNED_URL_TTL_SECONDS,
      contentType: useThumb ? "image/webp" : file.mimeType,
      disposition: inline || useThumb ? "inline" : "attachment",
      filename: useThumb ? `${file.originalName}.webp` : file.originalName,
    });
  },

  async assertCanAccess(file: FileRecord, viewerId: string): Promise<void> {
    const isOwner = file.ownerId.toString() === viewerId;
    // Others only see a file once it has been sent in a message.
    if (!isOwner && file.status !== "attached") throw new NotFoundError("File not found", "FILE_NOT_FOUND");
    const conversation = await conversationService.requireParticipant(file.conversationId.toString(), viewerId).catch(() => null);
    if (!conversation || !isParticipant(conversation, viewerId)) throw new NotFoundError("File not found", "FILE_NOT_FOUND");
  },

  /** Removes an upload that was never sent (e.g. the user removed it from the composer). */
  async deletePending(ownerId: string, fileId: string): Promise<void> {
    const file = Types.ObjectId.isValid(fileId) ? await fileRepository.findById(fileId) : null;
    if (!file || file.ownerId.toString() !== ownerId) throw new NotFoundError("File not found", "FILE_NOT_FOUND");
    if (file.status !== "pending") throw new ConflictError("This file was already sent. Delete the message instead.");
    await this.removeFiles([file]);
  },

  /** Background removal of a deleted message's attachments. */
  deleteAttachments(fileIds: Types.ObjectId[]): void {
    if (fileIds.length === 0) return;
    fileRepository
      .findByIds(fileIds)
      .then((files) => this.removeFiles(files))
      .catch((err) => logger.error({ err, event: "file.delete_failed" }, "failed to delete attachments"));
  },

  async removeFiles(files: FileRecord[]): Promise<void> {
    const storage = getStorage();
    await Promise.all(
      files.flatMap((f) => [f.storageKey, f.thumbnailKey].filter(Boolean).map((key) => storage.delete(key!).catch(() => undefined))),
    );
    await fileRepository.deleteByIds(files.map((f) => f._id));
  },

  /** Deletes uploads that were never attached to a message. Safe to run on every instance. */
  async cleanupOrphans(maxAgeMs = ORPHAN_AGE_MS): Promise<number> {
    const orphans = await fileRepository.findOrphans(new Date(Date.now() - maxAgeMs), 200);
    if (orphans.length > 0) {
      await this.removeFiles(orphans);
      logger.info({ event: "file.orphans_removed", count: orphans.length }, "removed orphaned uploads");
    }
    return orphans.length;
  },
};
