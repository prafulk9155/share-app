/**
 * End-to-end encryption primitives (Web Crypto; identical in browsers and Node).
 *
 * - Identity: ECDH P-256 key pair per user. The public key is shared through
 *   the server; the private key only leaves the browser wrapped (AES-GCM) with
 *   a key-encryption key derived from a passkey (WebAuthn PRF) or a recovery code.
 * - Conversation key: ECDH(my private, their public) → HKDF-SHA-256 bound to
 *   the conversation id and both key ids → AES-256-GCM. Both sides derive the
 *   same key independently; nothing secret is exchanged through the server.
 * - Messages: JSON payload sealed with AES-256-GCM, random 96-bit IV, and
 *   associated data binding the ciphertext to its conversation and sender.
 * - Files: a fresh random AES-256-GCM key per file, carried inside the
 *   (encrypted) message payload.
 */

const VERSION = "pulse-e2ee-v1";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function subtle(): SubtleCrypto {
  if (!globalThis.crypto?.subtle) throw new Error("Web Crypto is not available (a secure context is required)");
  return globalThis.crypto.subtle;
}

/** Copies into a fresh ArrayBuffer-backed view (Web Crypto rejects SharedArrayBuffer views). */
function bytes(data: ArrayBuffer | Uint8Array): Uint8Array<ArrayBuffer> {
  const source = data instanceof Uint8Array ? data : new Uint8Array(data);
  const out = new Uint8Array(new ArrayBuffer(source.byteLength));
  out.set(source);
  return out;
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(length));
  globalThis.crypto.getRandomValues(out);
  return out;
}

export const base64url = {
  encode(data: ArrayBuffer | Uint8Array): string {
    const view = data instanceof Uint8Array ? data : new Uint8Array(data);
    let binary = "";
    for (let i = 0; i < view.length; i += 0x8000) binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  decode(value: string): Uint8Array<ArrayBuffer> {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  },
};

const ECDH: EcKeyImportParams = { name: "ECDH", namedCurve: "P-256" };

// ─── Identity keys ──────────────────────────────────────────────────────────

/** New identity key pair. Extractable only so the private key can be wrapped once. */
export async function generateIdentityKeyPair(): Promise<CryptoKeyPair> {
  return subtle().generateKey(ECDH, true, ["deriveBits"]) as Promise<CryptoKeyPair>;
}

export async function exportPublicKey(key: CryptoKey): Promise<string> {
  return base64url.encode(await subtle().exportKey("raw", key));
}

export async function importPublicKey(publicKey: string): Promise<CryptoKey> {
  return subtle().importKey("raw", base64url.decode(publicKey), ECDH, true, []);
}

export async function exportPrivateKey(key: CryptoKey): Promise<Uint8Array<ArrayBuffer>> {
  return bytes(await subtle().exportKey("pkcs8", key));
}

/** Non-extractable private key: usable for key agreement, impossible to export. */
export async function importPrivateKey(pkcs8: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return subtle().importKey("pkcs8", pkcs8, ECDH, false, ["deriveBits"]);
}

/** Short stable identifier of a public key (first 16 bytes of its SHA-256). */
export async function keyIdFor(publicKey: string): Promise<string> {
  const digest = await subtle().digest("SHA-256", base64url.decode(publicKey));
  return base64url.encode(new Uint8Array(digest).subarray(0, 16));
}

// ─── Wrapping the private key ───────────────────────────────────────────────

async function aesKey(raw: Uint8Array<ArrayBuffer>, usages: KeyUsage[]): Promise<CryptoKey> {
  return subtle().importKey("raw", raw, { name: "AES-GCM" }, false, usages);
}

/** Key-encryption key from a passkey's PRF output (32 random-looking bytes). */
export async function kekFromPrf(prfOutput: ArrayBuffer | Uint8Array, salt: string): Promise<CryptoKey> {
  const material = await subtle().importKey("raw", bytes(prfOutput), "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: base64url.decode(salt), info: encoder.encode(`${VERSION}|kek|passkey`) },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export const RECOVERY_ITERATIONS = 600_000;

/** Key-encryption key from a recovery code (PBKDF2-SHA-256). */
export async function kekFromRecoveryCode(code: string, salt: string, iterations = RECOVERY_ITERATIONS): Promise<CryptoKey> {
  const material = await subtle().importKey("raw", encoder.encode(normalizeRecoveryCode(code)), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: base64url.decode(salt), iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function wrapPrivateKey(pkcs8: Uint8Array<ArrayBuffer>, kek: CryptoKey): Promise<{ iv: string; wrapped: string }> {
  const iv = randomBytes(12);
  const wrapped = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(`${VERSION}|wrap`) }, kek, pkcs8);
  return { iv: base64url.encode(iv), wrapped: base64url.encode(wrapped) };
}

/** Throws if the passkey/recovery code is wrong (AES-GCM authentication fails). */
export async function unwrapPrivateKey(wrapped: { iv: string; wrapped: string }, kek: CryptoKey): Promise<Uint8Array<ArrayBuffer>> {
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: base64url.decode(wrapped.iv), additionalData: encoder.encode(`${VERSION}|wrap`) },
    kek,
    base64url.decode(wrapped.wrapped),
  );
  return bytes(plain);
}

// ─── Recovery codes ─────────────────────────────────────────────────────────

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I

/** 24 characters from a 32-symbol alphabet = 120 bits, shown as XXXX-XXXX-…. */
export function generateRecoveryCode(): string {
  const random = randomBytes(24);
  const chars = Array.from(random, (b) => ALPHABET[b % 32]).join("");
  return chars.match(/.{4}/g)!.join("-");
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

// ─── Conversation keys and sealing ──────────────────────────────────────────

export async function deriveConversationKey(params: {
  myPrivateKey: CryptoKey;
  theirPublicKey: CryptoKey;
  conversationId: string;
  keyIds: [string, string];
}): Promise<CryptoKey> {
  const secret = await subtle().deriveBits({ name: "ECDH", public: params.theirPublicKey }, params.myPrivateKey, 256);
  const material = await subtle().importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  const info = `${VERSION}|conversation|${params.conversationId}|${[...params.keyIds].sort().join("|")}`;
  return subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: encoder.encode(VERSION), info: encoder.encode(info) },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export interface Sealed {
  iv: string;
  ct: string;
}

export async function sealJSON(key: CryptoKey, data: unknown, associatedData: string): Promise<Sealed> {
  const iv = randomBytes(12);
  const ct = await subtle().encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(associatedData) },
    key,
    encoder.encode(JSON.stringify(data)),
  );
  return { iv: base64url.encode(iv), ct: base64url.encode(ct) };
}

export async function openJSON<T>(key: CryptoKey, sealed: Sealed, associatedData: string): Promise<T> {
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: base64url.decode(sealed.iv), additionalData: encoder.encode(associatedData) },
    key,
    base64url.decode(sealed.ct),
  );
  return JSON.parse(decoder.decode(plain)) as T;
}

/** Associated data: a ciphertext can't be replayed into another conversation or attributed to another sender. */
export function messageAAD(conversationId: string, senderId: string, part: "body" | "preview"): string {
  return `${VERSION}|${part}|${conversationId}|${senderId}`;
}

// ─── Files ──────────────────────────────────────────────────────────────────

export function newFileKey(): string {
  return base64url.encode(randomBytes(32));
}

export async function encryptBytes(data: ArrayBuffer | Uint8Array, fileKey: string): Promise<{ iv: string; data: ArrayBuffer }> {
  const iv = randomBytes(12);
  const key = await aesKey(base64url.decode(fileKey), ["encrypt"]);
  const encrypted = await subtle().encrypt({ name: "AES-GCM", iv }, key, bytes(data));
  return { iv: base64url.encode(iv), data: encrypted };
}

export async function decryptBytes(data: ArrayBuffer | Uint8Array, fileKey: string, iv: string): Promise<ArrayBuffer> {
  const key = await aesKey(base64url.decode(fileKey), ["decrypt"]);
  return subtle().decrypt({ name: "AES-GCM", iv: base64url.decode(iv) }, key, bytes(data));
}

// ─── Verification ───────────────────────────────────────────────────────────

/**
 * Security code both people see identically: 60 digits from SHA-256 over
 * both public keys (sorted). If the server swapped a key, the codes differ.
 */
export async function safetyNumber(publicKeyA: string, publicKeyB: string): Promise<string> {
  const [first, second] = [publicKeyA, publicKeyB].sort();
  const digest = new Uint8Array(await subtle().digest("SHA-256", encoder.encode(`${VERSION}|safety|${first}|${second}`)));
  let digits = "";
  for (let i = 0; i < 12; i++) {
    const chunk = ((digest[i * 2]! << 8) | digest[i * 2 + 1]!) % 100_000;
    digits += String(chunk).padStart(5, "0");
  }
  return digits.match(/.{5}/g)!.join(" ");
}
