import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/config/env";

/** 256-bit random, URL-safe token. */
export function generateToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/**
 * Tokens are stored as keyed hashes so that a database leak alone cannot be
 * used to hijack sessions or reset passwords.
 */
export function hashToken(token: string, purpose: "session" | "password-reset" | "email-verification" = "session"): string {
  return createHmac("sha256", getEnv().AUTH_SECRET).update(`${purpose}:${token}`).digest("hex");
}

export function signValue(value: string): string {
  return createHmac("sha256", getEnv().AUTH_SECRET).update(value).digest("base64url");
}

export function verifySignature(value: string, signature: string): boolean {
  const expected = Buffer.from(signValue(value));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
