/** End-to-end encryption shapes shared by client and server. */

/** What the server stores and relays for an encrypted message: opaque ciphertext plus key ids. */
export interface E2EEEnvelope {
  v: 1;
  /** AES-GCM IV, base64url. */
  iv: string;
  /** Ciphertext, base64url. */
  ct: string;
  /** Sender's identity key id at the time of sending. */
  sk: string;
  /** Recipient's identity key id at the time of sending. */
  rk: string;
}

/** Encrypted file reference inside a payload (the file key never reaches the server in clear). */
export interface E2EEAttachment {
  fileId: string;
  name: string;
  mime: string;
  size: number;
  kind: "image" | "file";
  key: string;
  iv: string;
  width?: number | null;
  height?: number | null;
  thumb?: { fileId: string; iv: string; width: number; height: number } | null;
}

/** The plaintext inside a message envelope. */
export interface E2EEPayload {
  text: string;
  attachments: E2EEAttachment[];
  reply?: { messageId: string; senderId: string; snippet: string } | null;
}

/** The plaintext inside a preview envelope (chat list, notifications). */
export interface E2EEPreview {
  text: string;
}

/** A wrapped copy of the user's private key. */
export interface WrappedKeyDTO {
  id: string;
  type: "passkey" | "recovery";
  label: string;
  credentialId: string | null;
  salt: string;
  iv: string;
  wrapped: string;
  iterations: number | null;
  createdAt: string;
}

/** The signed-in user's own key material (private key only in wrapped form). */
export interface OwnKeysDTO {
  keyId: string;
  publicKey: string;
  createdAt: string;
  wrappedKeys: WrappedKeyDTO[];
}

export interface PublicKeyDTO {
  keyId: string;
  publicKey: string;
  createdAt: string;
  current: boolean;
}
