"use client";

import { api } from "@/lib/client/api";
import type { ConversationDTO } from "@/types";
import type { E2EEAttachment, E2EEEnvelope, E2EEPayload, E2EEPreview, PublicKeyDTO } from "@/types/e2ee";
import { decryptBytes, deriveConversationKey, importPublicKey, messageAAD, openJSON, sealJSON } from "./crypto";
import { getUnlocked } from "./keystore";

/**
 * Conversation-level encryption on top of the identity keys:
 * key derivation (cached), sealing outgoing payloads, opening incoming ones,
 * and decrypting file blobs into object URLs.
 */

export class E2EELockedError extends Error {
  constructor() {
    super("Unlock encryption to read messages");
    this.name = "E2EELockedError";
  }
}

export class E2EEOldKeyError extends Error {
  constructor() {
    super("Encrypted with an older key");
    this.name = "E2EEOldKeyError";
  }
}

const conversationKeys = new Map<string, Promise<CryptoKey>>();
const publicKeyHistory = new Map<string, Promise<PublicKeyDTO[]>>();

async function peerPublicKey(peerId: string, keyId: string, hint?: { keyId: string | null; publicKey: string | null }): Promise<CryptoKey> {
  if (hint?.keyId === keyId && hint.publicKey) return importPublicKey(hint.publicKey);
  let history = publicKeyHistory.get(peerId);
  if (!history) {
    history = api<{ keys: PublicKeyDTO[] }>(`/api/e2ee/public-keys/${peerId}`).then((r) => r.keys);
    publicKeyHistory.set(peerId, history);
    history.catch(() => publicKeyHistory.delete(peerId));
  }
  const match = (await history).find((k) => k.keyId === keyId);
  if (!match) throw new E2EEOldKeyError();
  return importPublicKey(match.publicKey);
}

async function conversationKey(params: {
  conversationId: string;
  myKeyId: string;
  peerId: string;
  peerKeyId: string;
  peerHint?: { keyId: string | null; publicKey: string | null };
}): Promise<CryptoKey> {
  const unlocked = getUnlocked();
  if (!unlocked) throw new E2EELockedError();
  // Only the current private key is kept on the device.
  if (unlocked.keys.keyId !== params.myKeyId) throw new E2EEOldKeyError();
  const cacheKey = `${params.conversationId}|${params.myKeyId}|${params.peerKeyId}`;
  let key = conversationKeys.get(cacheKey);
  if (!key) {
    key = peerPublicKey(params.peerId, params.peerKeyId, params.peerHint).then((theirPublicKey) =>
      deriveConversationKey({
        myPrivateKey: unlocked.privateKey,
        theirPublicKey,
        conversationId: params.conversationId,
        keyIds: [params.myKeyId, params.peerKeyId],
      }),
    );
    conversationKeys.set(cacheKey, key);
    key.catch(() => conversationKeys.delete(cacheKey));
  }
  return key;
}

/** Forget derived keys (on lock, logout or a key change). */
export function clearE2EECaches(): void {
  conversationKeys.clear();
  publicKeyHistory.clear();
  decryptedPayloads.clear();
  for (const url of objectUrls.values()) void url.then((u) => URL.revokeObjectURL(u)).catch(() => undefined);
  objectUrls.clear();
}

// ─── Sealing ───────────────────────────────────────────────────────────────

export async function sealForConversation(
  conversation: ConversationDTO,
  senderId: string,
  payload: E2EEPayload,
  preview: E2EEPreview,
): Promise<{ e2ee: E2EEEnvelope; e2eePreview: E2EEEnvelope }> {
  const unlocked = getUnlocked();
  if (!unlocked) throw new E2EELockedError();
  const peerKeyId = conversation.e2ee.participantKeyId;
  if (!peerKeyId) throw new Error(`@${conversation.participant.username} hasn't set up encryption yet`);
  const key = await conversationKey({
    conversationId: conversation.id,
    myKeyId: unlocked.keys.keyId,
    peerId: conversation.participant.id,
    peerKeyId,
    peerHint: { keyId: peerKeyId, publicKey: conversation.e2ee.participantPublicKey },
  });
  const ids = { sk: unlocked.keys.keyId, rk: peerKeyId };
  const [body, short] = await Promise.all([
    sealJSON(key, payload, messageAAD(conversation.id, senderId, "body")),
    sealJSON(key, preview, messageAAD(conversation.id, senderId, "preview")),
  ]);
  return { e2ee: { v: 1, ...body, ...ids }, e2eePreview: { v: 1, ...short, ...ids } };
}

// ─── Opening ───────────────────────────────────────────────────────────────

export interface OpenContext {
  meId: string;
  /** The other participant in the conversation. */
  peerId: string;
  peerHint?: { keyId: string | null; publicKey: string | null };
}

async function openEnvelope<T>(
  envelope: E2EEEnvelope,
  part: "body" | "preview",
  message: { conversationId: string; senderId: string },
  context: OpenContext,
): Promise<T> {
  const mine = message.senderId === context.meId;
  const key = await conversationKey({
    conversationId: message.conversationId,
    myKeyId: mine ? envelope.sk : envelope.rk,
    peerId: context.peerId,
    peerKeyId: mine ? envelope.rk : envelope.sk,
    peerHint: context.peerHint,
  });
  return openJSON<T>(key, envelope, messageAAD(message.conversationId, message.senderId, part));
}

const decryptedPayloads = new Map<string, E2EEPayload>();

export function payloadCacheKey(message: { id: string; updatedAt: string }): string {
  return `${message.id}|${message.updatedAt}`;
}

export function peekPayload(message: { id: string; updatedAt: string }): E2EEPayload | undefined {
  return decryptedPayloads.get(payloadCacheKey(message));
}

export function rememberPayload(message: { id: string; updatedAt: string }, payload: E2EEPayload): void {
  decryptedPayloads.set(payloadCacheKey(message), payload);
}

export async function openMessage(
  message: { id: string; updatedAt: string; conversationId: string; senderId: string; e2ee: E2EEEnvelope },
  context: OpenContext,
): Promise<E2EEPayload> {
  const cached = peekPayload(message);
  if (cached) return cached;
  const payload = await openEnvelope<E2EEPayload>(message.e2ee, "body", message, context);
  rememberPayload(message, payload);
  return payload;
}

export async function openPreview(
  envelope: E2EEEnvelope,
  message: { conversationId: string; senderId: string },
  context: OpenContext,
): Promise<string> {
  return (await openEnvelope<E2EEPreview>(envelope, "preview", message, context)).text;
}

export function previewText(payload: E2EEPayload): string {
  const text = payload.text.replace(/\s+/g, " ").trim();
  const files = payload.attachments;
  let label = "";
  if (files.length) {
    const images = files.filter((f) => f.kind === "image").length;
    if (images === files.length) label = images === 1 ? "📷 Photo" : `📷 ${images} photos`;
    else if (files.length === 1) label = `📄 ${files[0]!.name}`;
    else label = `📎 ${files.length} files`;
  }
  const short = text.length > 80 ? `${text.slice(0, 79)}…` : text;
  return label ? (short ? `${label} · ${short}` : label) : short;
}

// ─── Files ─────────────────────────────────────────────────────────────────

const objectUrls = new Map<string, Promise<string>>();
const MAX_OBJECT_URLS = 150;

/** Downloads an encrypted blob through the app, decrypts it, and returns an object URL (cached). */
export function decryptedFileUrl(fileId: string, key: string, iv: string, mime: string): Promise<string> {
  const cacheKey = `${fileId}|${iv}`;
  let url = objectUrls.get(cacheKey);
  if (!url) {
    url = (async () => {
      const res = await fetch(`/api/files/${fileId}/blob`, { credentials: "same-origin" });
      if (!res.ok) throw new Error(`Couldn't load file (${res.status})`);
      const plain = await decryptBytes(await res.arrayBuffer(), key, iv);
      return URL.createObjectURL(new Blob([plain], { type: mime || "application/octet-stream" }));
    })();
    objectUrls.set(cacheKey, url);
    url.catch(() => objectUrls.delete(cacheKey));
    if (objectUrls.size > MAX_OBJECT_URLS) {
      const [oldestKey, oldest] = objectUrls.entries().next().value!;
      objectUrls.delete(oldestKey);
      void oldest.then((u) => URL.revokeObjectURL(u)).catch(() => undefined);
    }
  }
  return url;
}

/** Seeds the cache with an object URL this tab already has (e.g. the sender's local preview). */
export function primeDecryptedUrl(fileId: string, iv: string, url: string): void {
  objectUrls.set(`${fileId}|${iv}`, Promise.resolve(url));
}

export async function downloadEncryptedFile(attachment: E2EEAttachment): Promise<void> {
  const url = await decryptedFileUrl(attachment.fileId, attachment.key, attachment.iv, attachment.mime);
  const link = document.createElement("a");
  link.href = url;
  link.download = attachment.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
