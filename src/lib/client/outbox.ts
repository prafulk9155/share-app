"use client";

import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { localPayloads, type RenderPayload } from "@/hooks/useE2EE";
import { previewText, primeDecryptedUrl, rememberPayload, sealForConversation } from "@/lib/e2ee/client";
import { encryptBytes, newFileKey } from "@/lib/e2ee/crypto";
import type { ConversationDTO, FileDTO, MessageDTO } from "@/types";
import type { E2EEAttachment, E2EEPayload } from "@/types/e2ee";
import type { SendMessagePayload } from "@/types/socket";
import { api, ApiError, errorMessage, uploadWithProgress } from "./api";
import { findConversation, findMessage, removeMessage, updateMessages, upsertConversation, upsertMessage } from "./cache";
import { getSocket } from "./socket";
import { clearUpload, setUploadProgress, uploadStore } from "./stores";

export interface StagedFile {
  id: string;
  file: File;
  kind: "image" | "file";
  previewUrl: string | null;
  width: number | null;
  height: number | null;
}

interface OutgoingMessage {
  clientId: string;
  conversationId: string;
  senderId: string;
  content: string;
  reply: { messageId: string; senderId: string; snippet: string } | null;
  files: StagedFile[];
  /** Encrypted uploads already stored, by staged file id (kept across retries). */
  encrypted: Record<string, E2EEAttachment>;
  inFlight: boolean;
  failed: boolean;
  attempts: number;
}

/**
 * Outgoing message queue. Every message is end-to-end encrypted here, in the
 * browser, before upload/send. Each message carries a client-generated id the
 * server uses as an idempotency key, so retries after timeouts or reconnects
 * never create duplicates; messages stay "pending" while offline and are
 * flushed automatically when the socket reconnects.
 */
const outbox = new Map<string, OutgoingMessage>();
const SEND_TIMEOUT_MS = 15_000;
const THUMBNAIL_MAX = 640;

export function newClientId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().replace(/-/g, "")
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function isRetryable(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 0 || err.status >= 500 || err.code === "E2EE_KEY_CHANGED";
  // Socket.IO ack timeout or transport error
  return err instanceof Error && !(err instanceof DOMException) && err.name !== "E2EELockedError";
}

/** Small WebP thumbnail made in the browser (the server can't see encrypted images). */
async function makeThumbnail(file: File): Promise<{ data: ArrayBuffer; width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, THUMBNAIL_MAX / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.8));
    return blob ? { data: await blob.arrayBuffer(), width, height } : null;
  } catch {
    return null;
  }
}

async function uploadEncrypted(
  conversationId: string,
  data: ArrayBuffer,
  kind: "image" | "file",
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const form = new FormData();
  form.append("conversationId", conversationId);
  form.append("encrypted", "1");
  form.append("kind", kind);
  form.append("file", new Blob([data], { type: "application/octet-stream" }), "encrypted.bin");
  const { file } = await uploadWithProgress<{ file: FileDTO }>("/api/files/upload", form, onProgress);
  return file.fileId;
}

export function queueMessage(
  qc: QueryClient,
  params: {
    conversationId: string;
    senderId: string;
    content: string;
    reply: { messageId: string; senderId: string; snippet: string } | null;
    files: StagedFile[];
  },
): void {
  const clientId = newClientId();
  const now = new Date().toISOString();
  const kind = params.files.length === 0 ? "text" : params.files.every((f) => f.kind === "image") ? "image" : "file";

  // What this tab renders until the server confirms (plaintext never leaves the browser).
  const local: RenderPayload = {
    text: params.content.trim(),
    attachments: params.files.map((f) => ({
      id: `local:${f.id}`,
      name: f.file.name,
      mime: f.file.type || "application/octet-stream",
      size: f.file.size,
      kind: f.kind,
      width: f.width,
      height: f.height,
      url: f.previewUrl,
      thumbnailUrl: f.previewUrl,
    })),
    reply: params.reply ? { ...params.reply, deleted: false } : null,
    encrypted: true,
  };
  localPayloads.set(clientId, local);

  const optimistic: MessageDTO = {
    id: `local:${clientId}`,
    clientId,
    conversationId: params.conversationId,
    senderId: params.senderId,
    type: kind,
    content: "",
    e2ee: null,
    attachments: [],
    replyTo: params.reply
      ? { messageId: params.reply.messageId, senderId: params.reply.senderId, type: "text", content: "", deleted: false }
      : null,
    status: "pending",
    deliveredAt: null,
    readAt: null,
    editedAt: null,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  upsertMessage(qc, optimistic);
  outbox.set(clientId, {
    clientId,
    conversationId: params.conversationId,
    senderId: params.senderId,
    content: params.content,
    reply: params.reply,
    files: params.files,
    encrypted: {},
    inFlight: false,
    failed: false,
    attempts: 0,
  });
  void process(qc, clientId);
}

async function freshConversation(qc: QueryClient, conversationId: string, force = false): Promise<ConversationDTO> {
  const cached = findConversation(qc, conversationId);
  if (cached && !force) return cached;
  const { conversation } = await api<{ conversation: ConversationDTO }>(`/api/conversations/${conversationId}`);
  upsertConversation(qc, conversation);
  return conversation;
}

async function process(qc: QueryClient, clientId: string): Promise<void> {
  const item = outbox.get(clientId);
  if (!item || item.inFlight || item.failed) return;
  item.inFlight = true;

  try {
    // 1. Encrypt and upload files (each with its own random key).
    for (const staged of item.files) {
      if (item.encrypted[staged.id]) continue;
      const fileKey = newFileKey();
      const original = await encryptBytes(await staged.file.arrayBuffer(), fileKey);
      const fileId = await uploadEncrypted(item.conversationId, original.data, staged.kind, (p) => setUploadProgress(clientId, staged.id, p));
      let thumb: E2EEAttachment["thumb"] = null;
      if (staged.kind === "image") {
        const small = await makeThumbnail(staged.file);
        if (small) {
          const sealed = await encryptBytes(small.data, fileKey);
          thumb = { fileId: await uploadEncrypted(item.conversationId, sealed.data, "image"), iv: sealed.iv, width: small.width, height: small.height };
        }
      }
      // This tab already has the plaintext: reuse the local preview instead of downloading + decrypting.
      if (staged.previewUrl) {
        primeDecryptedUrl(fileId, original.iv, staged.previewUrl);
        if (thumb) primeDecryptedUrl(thumb.fileId, thumb.iv, staged.previewUrl);
      }
      item.encrypted[staged.id] = {
        fileId,
        name: staged.file.name,
        mime: staged.file.type || "application/octet-stream",
        size: staged.file.size,
        kind: staged.kind,
        key: fileKey,
        iv: original.iv,
        width: staged.width,
        height: staged.height,
        thumb,
      };
      setUploadProgress(clientId, staged.id, 1);
    }

    // 2. Seal text, file keys and reply quote for this conversation.
    const attachments = item.files.map((f) => item.encrypted[f.id]!);
    const payload: E2EEPayload = { text: item.content.trim(), attachments, reply: item.reply };
    const conversation = await freshConversation(qc, item.conversationId, item.attempts > 0);
    const { e2ee, e2eePreview } = await sealForConversation(conversation, item.senderId, payload, { text: previewText(payload) });

    const request: SendMessagePayload = {
      conversationId: item.conversationId,
      clientId,
      e2ee,
      e2eePreview,
      kind: attachments.length === 0 ? "text" : attachments.every((a) => a.kind === "image") ? "image" : "file",
      attachmentIds: attachments.flatMap((a) => (a.thumb ? [a.fileId, a.thumb.fileId] : [a.fileId])),
      ...(item.reply ? { replyToId: item.reply.messageId } : {}),
    };

    // 3. Send over the socket (HTTP while reconnecting).
    const socket = getSocket();
    let message: MessageDTO;
    if (socket.connected) {
      const ack = await socket.timeout(SEND_TIMEOUT_MS).emitWithAck("message:send", request);
      if (!ack.ok) {
        const status = ack.error.code === "INTERNAL_ERROR" ? 500 : ack.error.code === "E2EE_KEY_CHANGED" ? 409 : 400;
        throw new ApiError(ack.error.code, ack.error.message, status);
      }
      message = ack.data.message;
    } else {
      message = (await api<{ message: MessageDTO }>("/api/messages", { body: request })).message;
    }

    outbox.delete(clientId);
    clearUpload(clientId);
    // Keep showing the plaintext we already have; no need to decrypt our own message.
    rememberPayload(message, payload);
    localPayloads.delete(clientId);
    upsertMessage(qc, message);
  } catch (err) {
    item.inFlight = false;
    if (isRetryable(err) && item.attempts < 5) {
      // Stays pending: retried with backoff (and again by flushOutbox() on reconnect).
      item.attempts += 1;
      setTimeout(() => void process(qc, clientId), Math.min(1_000 * 2 ** item.attempts, 20_000));
      return;
    }
    item.failed = true;
    uploadStore.set((prev) => ({ ...prev, [clientId]: { files: prev[clientId]?.files ?? {}, error: errorMessage(err) } }));
    updateMessages(qc, item.conversationId, (m) => (m.clientId === clientId && m.status === "pending" ? { ...m, status: "failed" } : m));
    toast.error(errorMessage(err, "Message not sent"));
  }
}

export function retryMessage(qc: QueryClient, conversationId: string, clientId: string): void {
  const item = outbox.get(clientId);
  if (!item) return;
  item.failed = false;
  item.attempts = 0;
  uploadStore.set((prev) => ({ ...prev, [clientId]: { files: prev[clientId]?.files ?? {} } }));
  updateMessages(qc, conversationId, (m) => (m.clientId === clientId ? { ...m, status: "pending" } : m));
  void process(qc, clientId);
}

export function discardMessage(qc: QueryClient, conversationId: string, clientId: string): void {
  const item = outbox.get(clientId);
  outbox.delete(clientId);
  clearUpload(clientId);
  localPayloads.delete(clientId);
  item?.files.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl));
  // Uploaded-but-unsent blobs are cleaned up server-side as well.
  Object.values(item?.encrypted ?? {}).forEach((a) => {
    void api(`/api/files/${a.fileId}`, { method: "DELETE" }).catch(() => undefined);
    if (a.thumb) void api(`/api/files/${a.thumb.fileId}`, { method: "DELETE" }).catch(() => undefined);
  });
  removeMessage(qc, conversationId, (m) => m.clientId === clientId && m.id.startsWith("local:"));
}

export function hasPending(): boolean {
  return [...outbox.values()].some((m) => !m.failed);
}

/** Retries everything still pending (called after reconnecting). */
export function flushOutbox(qc: QueryClient): void {
  for (const item of outbox.values()) {
    if (!item.failed && !item.inFlight) {
      if (findMessage(qc, item.conversationId, (m) => m.clientId === item.clientId && !m.id.startsWith("local:"))) {
        outbox.delete(item.clientId); // the server already has it
        continue;
      }
      item.attempts = 0;
      void process(qc, item.clientId);
    }
  }
}
