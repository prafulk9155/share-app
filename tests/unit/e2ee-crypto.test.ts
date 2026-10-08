import { describe, expect, it } from "vitest";
import {
  base64url,
  decryptBytes,
  deriveConversationKey,
  encryptBytes,
  exportPrivateKey,
  exportPublicKey,
  generateIdentityKeyPair,
  generateRecoveryCode,
  importPrivateKey,
  importPublicKey,
  kekFromPrf,
  kekFromRecoveryCode,
  keyIdFor,
  messageAAD,
  newFileKey,
  normalizeRecoveryCode,
  openJSON,
  randomBytes,
  safetyNumber,
  sealJSON,
  unwrapPrivateKey,
  wrapPrivateKey,
} from "@/lib/e2ee/crypto";

async function user() {
  const pair = await generateIdentityKeyPair();
  const publicKey = await exportPublicKey(pair.publicKey);
  return { pair, publicKey, keyId: await keyIdFor(publicKey) };
}

describe("e2ee crypto", () => {
  it("base64url round-trips arbitrary bytes", () => {
    const data = randomBytes(1000);
    expect(base64url.decode(base64url.encode(data))).toEqual(data);
  });

  it("both participants derive the same conversation key", async () => {
    const alice = await user();
    const bob = await user();
    const conversationId = "6ac77a892a68fbdabd73ac76";
    const keyIds: [string, string] = [alice.keyId, bob.keyId];

    const aliceKey = await deriveConversationKey({
      myPrivateKey: alice.pair.privateKey,
      theirPublicKey: await importPublicKey(bob.publicKey),
      conversationId,
      keyIds,
    });
    const bobKey = await deriveConversationKey({
      myPrivateKey: bob.pair.privateKey,
      theirPublicKey: await importPublicKey(alice.publicKey),
      conversationId,
      keyIds: [bob.keyId, alice.keyId],
    });

    const aad = messageAAD(conversationId, "alice-id", "body");
    const sealed = await sealJSON(aliceKey, { text: "Hello Bob 👋" }, aad);
    expect(sealed.ct).not.toContain("Hello");
    await expect(openJSON(bobKey, sealed, aad)).resolves.toEqual({ text: "Hello Bob 👋" });
  });

  it("rejects ciphertext moved to another conversation, sender, or a third party", async () => {
    const alice = await user();
    const bob = await user();
    const eve = await user();
    const key = (me: typeof alice, them: typeof alice, conversationId: string) =>
      importPublicKey(them.publicKey).then((theirPublicKey) =>
        deriveConversationKey({ myPrivateKey: me.pair.privateKey, theirPublicKey, conversationId, keyIds: [me.keyId, them.keyId] }),
      );

    const sealed = await sealJSON(await key(alice, bob, "conv-1"), { text: "secret" }, messageAAD("conv-1", "alice", "body"));
    const bobKey = await key(bob, alice, "conv-1");
    await expect(openJSON(bobKey, sealed, messageAAD("conv-2", "alice", "body"))).rejects.toThrow();
    await expect(openJSON(bobKey, sealed, messageAAD("conv-1", "bob", "body"))).rejects.toThrow();
    await expect(openJSON(await key(eve, alice, "conv-1"), sealed, messageAAD("conv-1", "alice", "body"))).rejects.toThrow();
  });

  it("wraps and unwraps the private key with a passkey PRF output", async () => {
    const alice = await user();
    const pkcs8 = await exportPrivateKey(alice.pair.privateKey);
    const salt = base64url.encode(randomBytes(32));
    const prf = randomBytes(32);

    const wrapped = await wrapPrivateKey(pkcs8, await kekFromPrf(prf, salt));
    const restored = await unwrapPrivateKey(wrapped, await kekFromPrf(prf, salt));
    expect(restored).toEqual(pkcs8);
    await expect(unwrapPrivateKey(wrapped, await kekFromPrf(randomBytes(32), salt))).rejects.toThrow();

    // The restored key is usable but not exportable.
    const usable = await importPrivateKey(restored);
    expect(usable.extractable).toBe(false);
  });

  it("wraps with a recovery code, tolerant of formatting", async () => {
    const alice = await user();
    const pkcs8 = await exportPrivateKey(alice.pair.privateKey);
    const code = generateRecoveryCode();
    expect(code).toMatch(/^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/);
    const salt = base64url.encode(randomBytes(16));

    const wrapped = await wrapPrivateKey(pkcs8, await kekFromRecoveryCode(code, salt, 1000));
    const typed = ` ${code.toLowerCase().replace(/-/g, " ")} `;
    expect(normalizeRecoveryCode(typed)).toBe(normalizeRecoveryCode(code));
    await expect(unwrapPrivateKey(wrapped, await kekFromRecoveryCode(typed, salt, 1000))).resolves.toEqual(pkcs8);
    await expect(unwrapPrivateKey(wrapped, await kekFromRecoveryCode(generateRecoveryCode(), salt, 1000))).rejects.toThrow();
  });

  it("encrypts files with per-file keys", async () => {
    const data = randomBytes(50_000);
    const fileKey = newFileKey();
    const sealed = await encryptBytes(data, fileKey);
    expect(sealed.data.byteLength).toBe(data.byteLength + 16);
    expect(new Uint8Array(await decryptBytes(sealed.data, fileKey, sealed.iv))).toEqual(data);
    await expect(decryptBytes(sealed.data, newFileKey(), sealed.iv)).rejects.toThrow();
  });

  it("produces the same 60-digit safety number for both participants", async () => {
    const alice = await user();
    const bob = await user();
    const a = await safetyNumber(alice.publicKey, bob.publicKey);
    expect(a).toBe(await safetyNumber(bob.publicKey, alice.publicKey));
    expect(a.replace(/ /g, "")).toMatch(/^\d{60}$/);
    expect(a).not.toBe(await safetyNumber(alice.publicKey, (await user()).publicKey));
  });
});
