"use client";

import { base64url, randomBytes } from "./crypto";

/**
 * Passkeys as an unlock factor for the encryption key, via the WebAuthn PRF
 * extension: the authenticator derives a secret from a salt that only that
 * passkey can reproduce. Login itself does not use passkeys.
 */

export class PasskeyUnsupportedError extends Error {
  constructor(message = "This browser or device can't use passkeys for encryption") {
    super(message);
    this.name = "PasskeyUnsupportedError";
  }
}

type PrfResults = { enabled?: boolean; results?: { first?: ArrayBuffer } };

function prfOf(credential: PublicKeyCredential): PrfResults | undefined {
  return (credential.getClientExtensionResults() as { prf?: PrfResults }).prf;
}

export function passkeysAvailable(): boolean {
  return typeof window !== "undefined" && "PublicKeyCredential" in window && Boolean(navigator.credentials);
}

function rpId(): string {
  return window.location.hostname;
}

export interface PasskeySecret {
  credentialId: string;
  salt: string;
  prfOutput: ArrayBuffer;
}

/** Evaluates PRF for one of the given passkeys (the user picks which). */
export async function evaluatePasskey(passkeys: { credentialId: string; salt: string }[]): Promise<PasskeySecret> {
  if (!passkeysAvailable()) throw new PasskeyUnsupportedError();
  const evalByCredential = Object.fromEntries(passkeys.map((p) => [p.credentialId, { first: base64url.decode(p.salt) }]));
  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32),
      rpId: rpId(),
      userVerification: "required",
      timeout: 120_000,
      allowCredentials: passkeys.map((p) => ({ type: "public-key" as const, id: base64url.decode(p.credentialId) })),
      extensions: { prf: { evalByCredential } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!assertion) throw new Error("Passkey request was cancelled");
  const output = prfOf(assertion)?.results?.first;
  if (!output) throw new PasskeyUnsupportedError();
  const credentialId = base64url.encode(assertion.rawId);
  const match = passkeys.find((p) => p.credentialId === credentialId);
  if (!match) throw new Error("Unknown passkey");
  return { credentialId, salt: match.salt, prfOutput: output };
}

/** Creates a passkey for this site and returns its PRF secret. */
export async function createPasskey(user: { id: string; username: string; name: string }): Promise<PasskeySecret> {
  if (!passkeysAvailable()) throw new PasskeyUnsupportedError();
  const salt = base64url.encode(randomBytes(32));
  const credential = (await navigator.credentials.create({
    publicKey: {
      rp: { name: "Pulse", id: rpId() },
      user: { id: new TextEncoder().encode(user.id), name: user.username, displayName: user.name },
      challenge: randomBytes(32),
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
      timeout: 120_000,
      extensions: { prf: { eval: { first: base64url.decode(salt) } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("Passkey creation was cancelled");

  const prf = prfOf(credential);
  if (prf?.enabled === false) throw new PasskeyUnsupportedError();
  const credentialId = base64url.encode(credential.rawId);
  // Some authenticators only return PRF output on a get(), not on create().
  if (prf?.results?.first) return { credentialId, salt, prfOutput: prf.results.first };
  const evaluated = await evaluatePasskey([{ credentialId, salt }]);
  return evaluated;
}
