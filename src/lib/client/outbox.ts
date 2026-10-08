"use client";

import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { FileDTO, MessageDTO } from "@/types";
import type { SendMessagePayload } from "@/types/socket";
import { api, ApiError, errorMessage, uploadWithProgress } from "./api";
import { findMessage, updateMessages, upsertMessage, removeMessage } from "./cache";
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
  content: string;
  replyToId?: string;
  files: StagedFile[];
  uploaded: Record<string, string>;
  inFlight: boolean;
  failed: boolean;
  attempts: number;
}

/**
 * Outgoing message queue. Each message carries a client-generated id that the
 * server uses as an idempotency key, so retries after timeouts or reconnects
 * never create duplicates. Messages stay "pending" while offline and are
 * flushed automatically when the socket reconnects.
 */
const outbox = new Map<string, OutgoingMessage>();
const SEND_TIMEOUT_MS = 15_000;

export function newClientId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().replace(/-/g, "")
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function isRetryable(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 0 || err.status >= 500;
  // Socket.IO ack timeout or transport error
  return err instanceof Error && !(err instanceof DOMException);
}

export function queueMessage(
  qc: QueryClient,
  params: { conversationId: string; senderId: string; content: string; replyTo: MessageDTO | null; files: StagedFile[] },
): void {
  const clientId = newClientId();
  const now = new Date().toISOString();
  const optimistic: MessageDTO = {
    id: `local:${clientId}`,
    clientId,
    conversationId: params.conversationId,
    senderId: params.senderId,
    type: params.files.length === 0 ? "text" : params.files.every((f) => f.kind === "image") ? "image" : "file",
    content: params.content.trim(),
    attachments: params.files.map((f) => ({
      fileId: `local:${f.id}`,
      originalName: f.file.name,
      mimeType: f.file.type || "application/octet-stream",
      size: f.file.size,
      kind: f.kind,
      url: f.previewUrl ?? "",
      thumbnailUrl: f.previewUrl,
      width: f.width,
      height: f.height,
    })),
    replyTo: params.replyTo
      ? {
          messageId: params.replyTo.id,
          senderId: params.replyTo.senderId,
          type: params.replyTo.type,
          content: params.replyTo.content || (params.replyTo.attachments.length ? "📎 Attachment" : ""),
          deleted: false,
        }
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
    content: params.content,
    replyToId: params.replyTo?.id,
    files: params.files,
    uploaded: {},
    inFlight: false,
    failed: false,
    attempts: 0,
  });
  void process(qc, clientId);
}

async function process(qc: QueryClient, clientId: string): Promise<void> {
  const item = outbox.get(clientId);
  if (!item || item.inFlight || item.failed) return;
  item.inFlight = true;

  try {
    for (const staged of item.files) {
      if (item.uploaded[staged.id]) continue;
      const form = new FormData();
      form.append("conversationId", item.conversationId);
      form.append("file", staged.file, staged.file.name);
      const { file } = await uploadWithProgress<{ file: FileDTO }>("/api/files/upload", form, (p) =>
        setUploadProgress(clientId, staged.id, p),
      );
      item.uploaded[staged.id] = file.fileId;
      setUploadProgress(clientId, staged.id, 1);
    }

    const payload: SendMessagePayload = {
      conversationId: item.conversationId,
      clientId,
      content: item.content,
      attachmentIds: item.files.map((f) => item.uploaded[f.id]!),
      ...(item.replyToId ? { replyToId: item.replyToId } : {}),
    };

    const socket = getSocket();
    let message: MessageDTO;
    if (socket.connected) {
      const ack = await socket.timeout(SEND_TIMEOUT_MS).emitWithAck("message:send", payload);
      if (!ack.ok) throw new ApiError(ack.error.code, ack.error.message, ack.error.code === "INTERNAL_ERROR" ? 500 : 400);
      message = ack.data.message;
    } else {
      // Socket is reconnecting: HTTP goes through the same service and fan-out.
      message = (await api<{ message: MessageDTO }>("/api/messages", { body: payload })).message;
    }

    outbox.delete(clientId);
    clearUpload(clientId);
    item.files.forEach((f) => f.previewUrl && setTimeout(() => URL.revokeObjectURL(f.previewUrl!), 30_000));
    upsertMessage(qc, message);
  } catch (err) {
    item.inFlight = false;
    if (isRetryable(err) && item.attempts < 5) {
      // Stays pending: retried with backoff, and again by flushOutbox() on reconnect.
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
  item?.files.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl));
  // Uploaded-but-unsent files are cleaned up server-side as well.
  Object.values(item?.uploaded ?? {}).forEach((fileId) => void api(`/api/files/${fileId}`, { method: "DELETE" }).catch(() => undefined));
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
