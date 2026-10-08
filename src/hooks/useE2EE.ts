"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useStore } from "@/lib/client/store";
import { decryptedFileUrl, openMessage, openPreview, peekPayload, type OpenContext } from "@/lib/e2ee/client";
import { e2eeStore, type E2EEState } from "@/lib/e2ee/keystore";
import type { AttachmentKind, ConversationDTO, MessageDTO } from "@/types";
import type { E2EEEnvelope, E2EEPayload } from "@/types/e2ee";

export function useE2EEState(): E2EEState {
  return useStore(e2eeStore, (s) => s);
}

/** An attachment ready to render, whether legacy (server URL), encrypted, or still uploading. */
export interface RenderAttachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  kind: AttachmentKind;
  width: number | null;
  height: number | null;
  /** Legacy/server-readable file, or a local preview while uploading. */
  url?: string | null;
  thumbnailUrl?: string | null;
  /** End-to-end encrypted file (decrypted in the browser). */
  enc?: { fileId: string; key: string; iv: string; thumb?: { fileId: string; iv: string } | null } | null;
}

export interface RenderPayload {
  text: string;
  attachments: RenderAttachment[];
  reply: { messageId: string; senderId: string; snippet: string; deleted: boolean } | null;
  encrypted: boolean;
}

/** Plaintext of messages this tab is still sending (keyed by clientId). */
export const localPayloads = new Map<string, RenderPayload>();

export function fromE2EEPayload(payload: E2EEPayload): RenderPayload {
  return {
    text: payload.text,
    attachments: payload.attachments.map((a) => ({
      id: a.fileId,
      name: a.name,
      mime: a.mime,
      size: a.size,
      kind: a.kind,
      width: a.width ?? a.thumb?.width ?? null,
      height: a.height ?? a.thumb?.height ?? null,
      enc: { fileId: a.fileId, key: a.key, iv: a.iv, thumb: a.thumb ? { fileId: a.thumb.fileId, iv: a.thumb.iv } : null },
    })),
    reply: payload.reply ? { ...payload.reply, deleted: false } : null,
    encrypted: true,
  };
}

function legacyPayload(message: MessageDTO): RenderPayload {
  return {
    text: message.content,
    attachments: message.attachments.map((a) => ({
      id: a.fileId,
      name: a.originalName,
      mime: a.mimeType,
      size: a.size,
      kind: a.kind,
      width: a.width,
      height: a.height,
      url: a.url,
      thumbnailUrl: a.thumbnailUrl,
    })),
    reply: message.replyTo
      ? { messageId: message.replyTo.messageId, senderId: message.replyTo.senderId, snippet: message.replyTo.content, deleted: message.replyTo.deleted }
      : null,
    encrypted: false,
  };
}

/** Who the other participant is, for decrypting messages in the current conversation. */
export const ConversationCryptoContext = createContext<OpenContext | null>(null);

export function openContextFor(conversation: Pick<ConversationDTO, "participant" | "e2ee">, meId: string): OpenContext {
  return {
    meId,
    peerId: conversation.participant.id,
    peerHint: { keyId: conversation.e2ee.participantKeyId, publicKey: conversation.e2ee.participantPublicKey },
  };
}

type PayloadState =
  | { status: "ready"; payload: RenderPayload }
  | { status: "decrypting"; payload: null }
  | { status: "error"; payload: null; error: string };

/** The readable content of a message: decrypted once, then served from cache. */
export function useMessagePayload(message: MessageDTO, contextOverride?: OpenContext | null): PayloadState {
  const fromContext = useContext(ConversationCryptoContext);
  const context = contextOverride ?? fromContext;
  const locked = useStore(e2eeStore, (s) => s.status !== "unlocked");
  const local = message.clientId ? localPayloads.get(message.clientId) : undefined;
  const cached = message.e2ee ? peekPayload(message) : undefined;
  const key = `${message.id}|${message.updatedAt}`;
  const [result, setResult] = useState<{ key: string; state: PayloadState } | null>(null);

  const immediate: PayloadState | null = local
    ? { status: "ready", payload: local }
    : !message.e2ee
      ? { status: "ready", payload: legacyPayload(message) }
      : cached
        ? { status: "ready", payload: fromE2EEPayload(cached) }
        : null;

  useEffect(() => {
    if (immediate || !message.e2ee || !context || locked) return;
    let cancelled = false;
    openMessage({ ...message, e2ee: message.e2ee }, context).then(
      (payload) => !cancelled && setResult({ key, state: { status: "ready", payload: fromE2EEPayload(payload) } }),
      (err: Error) =>
        !cancelled &&
        setResult({
          key,
          state: { status: "error", payload: null, error: err.name === "E2EEOldKeyError" ? "Encrypted with an older key" : "Couldn't decrypt this message" },
        }),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run per message version / key state only
  }, [key, Boolean(immediate), context, locked]);

  if (immediate) return immediate;
  if (result?.key === key) return result.state;
  return { status: "decrypting", payload: null };
}

/** Chat-list / notification preview: decrypted on the device, with a safe fallback. */
export function usePreviewText(
  envelope: E2EEEnvelope | null,
  message: { conversationId: string; senderId: string } | null,
  context: OpenContext | null,
  fallback: string,
): string {
  const locked = useStore(e2eeStore, (s) => s.status !== "unlocked");
  const cacheKey = envelope && message ? `${message.conversationId}|${envelope.iv}` : "";
  const [state, setState] = useState<{ key: string; text: string } | null>(null);

  useEffect(() => {
    if (!envelope || !message || !context || locked) return;
    let cancelled = false;
    openPreview(envelope, message, context).then(
      (text) => !cancelled && setState({ key: cacheKey, text }),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the envelope
  }, [cacheKey, locked]);

  if (!envelope) return fallback;
  return state?.key === cacheKey ? state.text : fallback;
}

/** Object URL for an encrypted file (fetched same-origin, decrypted locally). */
export function useDecryptedUrl(file: { fileId: string; key: string; iv: string; mime: string } | null): { url: string | null; failed: boolean } {
  const id = file ? `${file.fileId}|${file.iv}` : "";
  const [state, setState] = useState<{ id: string; url: string | null; failed: boolean } | null>(null);
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    decryptedFileUrl(file.fileId, file.key, file.iv, file.mime).then(
      (url) => !cancelled && setState({ id, url, failed: false }),
      () => !cancelled && setState({ id, url: null, failed: true }),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by file id + iv
  }, [id]);
  if (!file) return { url: null, failed: false };
  return state?.id === id ? { url: state.url, failed: state.failed } : { url: null, failed: false };
}
