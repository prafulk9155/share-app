"use client";

import { api } from "@/lib/client/api";
import { createStore } from "@/lib/client/store";
import type { OwnKeysDTO, WrappedKeyDTO } from "@/types/e2ee";
import {
  base64url,
  exportPrivateKey,
  exportPublicKey,
  generateIdentityKeyPair,
  generateRecoveryCode,
  importPrivateKey,
  kekFromPrf,
  kekFromRecoveryCode,
  randomBytes,
  RECOVERY_ITERATIONS,
  unwrapPrivateKey,
  wrapPrivateKey,
} from "./crypto";
import { createPasskey, evaluatePasskey, type PasskeySecret } from "./passkey";

export type E2EEState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "needs-setup" }
  | { status: "locked"; keys: OwnKeysDTO }
  | { status: "unlocked"; keys: OwnKeysDTO; privateKey: CryptoKey };

export const e2eeStore = createStore<E2EEState>({ status: "loading" });

let currentUserId: string | null = null;

// ─── IndexedDB: the unlocked key stays on this device, non-extractable ─────

const DB_NAME = "pulse-e2ee";
const STORE = "identity";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

type StoredIdentity = { keyId: string; privateKey: CryptoKey };

async function loadStored(userId: string): Promise<StoredIdentity | undefined> {
  try {
    return await idb<StoredIdentity | undefined>("readonly", (s) => s.get(userId) as IDBRequest<StoredIdentity | undefined>);
  } catch {
    return undefined;
  }
}

async function saveStored(userId: string, value: StoredIdentity): Promise<void> {
  try {
    await idb("readwrite", (s) => s.put(value, userId));
  } catch {
    // Private mode / storage blocked: the key stays in memory for this tab only.
  }
}

export async function forgetDevice(userId: string | null = currentUserId): Promise<void> {
  if (!userId) return;
  try {
    await idb("readwrite", (s) => s.delete(userId));
  } catch {
    // ignore
  }
}

// ─── Lifecycle ──────────────────────────────────────────────────────────────

/** Back to the initial state (after sign-out); the next `initE2EE` reloads. */
export function resetE2EE(): void {
  currentUserId = null;
  e2eeStore.set({ status: "loading" });
}

/** Loads the user's key state: not set up, locked on this device, or unlocked. */
export async function initE2EE(userId: string): Promise<void> {
  currentUserId = userId;
  try {
    const { keys } = await api<{ keys: OwnKeysDTO | null }>("/api/e2ee/keys");
    if (!keys) return e2eeStore.set({ status: "needs-setup" });
    const stored = await loadStored(userId);
    if (stored && stored.keyId === keys.keyId) return e2eeStore.set({ status: "unlocked", keys, privateKey: stored.privateKey });
    if (stored) await forgetDevice(userId); // keys were reset on another device
    e2eeStore.set({ status: "locked", keys });
  } catch (err) {
    e2eeStore.set({ status: "error", message: err instanceof Error ? err.message : "Couldn't load encryption keys" });
  }
}

async function finishUnlock(keys: OwnKeysDTO, pkcs8: Uint8Array<ArrayBuffer>): Promise<void> {
  const privateKey = await importPrivateKey(pkcs8);
  pkcs8.fill(0);
  if (currentUserId) await saveStored(currentUserId, { keyId: keys.keyId, privateKey });
  e2eeStore.set({ status: "unlocked", keys, privateKey });
}

function passkeyWraps(keys: OwnKeysDTO): WrappedKeyDTO[] {
  return keys.wrappedKeys.filter((k) => k.type === "passkey" && k.credentialId);
}

export function hasPasskey(keys: OwnKeysDTO): boolean {
  return passkeyWraps(keys).length > 0;
}

/** Unwraps the private key with one of the user's passkeys. Returns the PKCS#8 bytes. */
async function unwrapWithPasskey(keys: OwnKeysDTO): Promise<Uint8Array<ArrayBuffer>> {
  const wraps = passkeyWraps(keys);
  const secret = await evaluatePasskey(wraps.map((w) => ({ credentialId: w.credentialId!, salt: w.salt })));
  const wrap = wraps.find((w) => w.credentialId === secret.credentialId)!;
  return unwrapPrivateKey(wrap, await kekFromPrf(secret.prfOutput, wrap.salt));
}

/** Unwraps the private key with the recovery code. Throws "Wrong recovery code" on mismatch. */
async function unwrapWithRecovery(keys: OwnKeysDTO, code: string): Promise<Uint8Array<ArrayBuffer>> {
  for (const wrap of keys.wrappedKeys.filter((k) => k.type === "recovery")) {
    try {
      return await unwrapPrivateKey(wrap, await kekFromRecoveryCode(code, wrap.salt, wrap.iterations ?? RECOVERY_ITERATIONS));
    } catch {
      // try the next recovery wrap
    }
  }
  throw new Error("That recovery code doesn't match");
}

export async function unlockWithPasskey(): Promise<void> {
  const state = e2eeStore.get();
  if (state.status !== "locked") return;
  await finishUnlock(state.keys, await unwrapWithPasskey(state.keys));
}

export async function unlockWithRecoveryCode(code: string): Promise<void> {
  const state = e2eeStore.get();
  if (state.status !== "locked") return;
  await finishUnlock(state.keys, await unwrapWithRecovery(state.keys, code));
}

export async function lockDevice(): Promise<void> {
  const state = e2eeStore.get();
  await forgetDevice();
  if (state.status === "unlocked") e2eeStore.set({ status: "locked", keys: state.keys });
}

// ─── Creating keys ──────────────────────────────────────────────────────────

export interface PreparedKeys {
  publicKey: string;
  pkcs8: Uint8Array<ArrayBuffer>;
  recoveryCode: string;
  wrappedKeys: Array<{
    type: "passkey" | "recovery";
    label: string;
    credentialId?: string;
    salt: string;
    iv: string;
    wrapped: string;
    iterations?: number;
  }>;
}

async function recoveryWrap(pkcs8: Uint8Array<ArrayBuffer>, recoveryCode: string) {
  const salt = base64url.encode(randomBytes(16));
  const wrapped = await wrapPrivateKey(pkcs8, await kekFromRecoveryCode(recoveryCode, salt, RECOVERY_ITERATIONS));
  return { type: "recovery" as const, label: "Recovery code", salt, iterations: RECOVERY_ITERATIONS, ...wrapped };
}

async function passkeyWrap(pkcs8: Uint8Array<ArrayBuffer>, secret: PasskeySecret, label: string) {
  const wrapped = await wrapPrivateKey(pkcs8, await kekFromPrf(secret.prfOutput, secret.salt));
  return { type: "passkey" as const, label, credentialId: secret.credentialId, salt: secret.salt, ...wrapped };
}

export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Mac OS X/.test(ua) ? "Mac" : "This device";
  return `Passkey · ${os}`;
}

/**
 * Generates a new identity key pair and wraps it with a recovery code and,
 * if requested, a new passkey. Nothing is uploaded until `commitKeys`.
 */
export async function prepareKeys(options: { user: { id: string; username: string; name: string }; withPasskey: boolean }): Promise<PreparedKeys> {
  const pair = await generateIdentityKeyPair();
  const pkcs8 = await exportPrivateKey(pair.privateKey);
  const recoveryCode = generateRecoveryCode();
  const wrappedKeys: PreparedKeys["wrappedKeys"] = [await recoveryWrap(pkcs8, recoveryCode)];
  if (options.withPasskey) {
    const secret = await createPasskey(options.user);
    wrappedKeys.unshift(await passkeyWrap(pkcs8, secret, deviceLabel()));
  }
  return { publicKey: await exportPublicKey(pair.publicKey), pkcs8, recoveryCode, wrappedKeys };
}

/** Uploads prepared keys (first-time setup, or a reset with the account password). */
export async function commitKeys(prepared: PreparedKeys, options: { resetPassword?: string } = {}): Promise<void> {
  const body = { publicKey: prepared.publicKey, wrappedKeys: prepared.wrappedKeys };
  const { keys } = options.resetPassword
    ? await api<{ keys: OwnKeysDTO }>("/api/e2ee/keys", { method: "PUT", body: { ...body, password: options.resetPassword } })
    : await api<{ keys: OwnKeysDTO }>("/api/e2ee/keys", { method: "POST", body });
  await finishUnlock(keys, prepared.pkcs8);
}

/** Adds a passkey on this device as another way to unlock (needs the recovery code). */
export async function addPasskey(user: { id: string; username: string; name: string }, recoveryCode: string): Promise<void> {
  const state = e2eeStore.get();
  if (state.status !== "unlocked" && state.status !== "locked") throw new Error("Encryption isn't set up");
  const pkcs8 = await unwrapWithRecovery(state.keys, recoveryCode);
  const secret = await createPasskey(user);
  const wrap = await passkeyWrap(pkcs8, secret, deviceLabel());
  pkcs8.fill(0);
  const { keys } = await api<{ keys: OwnKeysDTO }>("/api/e2ee/keys/wrapped", { body: wrap });
  const current = e2eeStore.get();
  e2eeStore.set(current.status === "unlocked" ? { ...current, keys } : { status: "locked", keys });
}

export async function removeUnlockMethod(id: string): Promise<void> {
  const { keys } = await api<{ keys: OwnKeysDTO }>(`/api/e2ee/keys/wrapped/${id}`, { method: "DELETE" });
  const current = e2eeStore.get();
  if (current.status === "unlocked" || current.status === "locked") e2eeStore.set({ ...current, keys });
}

export function getUnlocked(): { keys: OwnKeysDTO; privateKey: CryptoKey } | null {
  const state = e2eeStore.get();
  return state.status === "unlocked" ? { keys: state.keys, privateKey: state.privateKey } : null;
}
