import { z } from "zod";
import { PASSWORD_MAX_LENGTH } from "./auth";

const BASE64URL = /^[A-Za-z0-9_-]+$/;
const b64 = (min: number, max: number) => z.string().min(min).max(max).regex(BASE64URL);

/** Raw uncompressed P-256 point: 65 bytes → 87 base64url characters. */
export const publicKeySchema = z.string().length(87).regex(BASE64URL);

export const wrappedKeyInputSchema = z
  .object({
    type: z.enum(["passkey", "recovery"]),
    label: z.string().trim().max(60).default(""),
    credentialId: b64(16, 1400).optional(),
    salt: b64(16, 88),
    iv: z.string().length(16).regex(BASE64URL),
    // PKCS#8 P-256 private key (~138 bytes) + 16-byte tag.
    wrapped: b64(100, 600),
    iterations: z.number().int().min(100_000).max(5_000_000).optional(),
  })
  .refine((v) => (v.type === "passkey" ? Boolean(v.credentialId) : true), "Passkey keys need a credential id")
  .refine((v) => (v.type === "recovery" ? Boolean(v.iterations) : true), "Recovery keys need an iteration count");
export type WrappedKeyInput = z.infer<typeof wrappedKeyInputSchema>;

export const setupKeysSchema = z
  .object({
    publicKey: publicKeySchema,
    wrappedKeys: z.array(wrappedKeyInputSchema).min(1).max(10),
  })
  .refine((v) => v.wrappedKeys.some((k) => k.type === "recovery"), "A recovery code is required");

export const resetKeysSchema = z
  .object({
    password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    publicKey: publicKeySchema,
    wrappedKeys: z.array(wrappedKeyInputSchema).min(1).max(10),
  })
  .refine((v) => v.wrappedKeys.some((k) => k.type === "recovery"), "A recovery code is required");
