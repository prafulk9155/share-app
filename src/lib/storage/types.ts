import type { Readable } from "node:stream";

export interface UploadOptions {
  contentType: string;
}

export interface SignedUrlOptions {
  /** Seconds until the URL expires. */
  expiresIn: number;
  contentType: string;
  /** Sets Content-Disposition. */
  disposition: "inline" | "attachment";
  filename: string;
}

export interface DownloadResult {
  stream: Readable;
  size: number;
}

/**
 * Object storage abstraction. MongoDB only stores keys; bytes live here.
 * Implementations: local disk (development), Cloudflare R2 (production), and
 * other S3-compatible stores (AWS S3, MinIO) through the same S3 client.
 */
export interface FileStorageService {
  readonly provider: "local" | "r2" | "s3";
  upload(key: string, body: Buffer, options: UploadOptions): Promise<void>;
  download(key: string): Promise<DownloadResult>;
  delete(key: string): Promise<void>;
  generateSignedUrl(key: string, options: SignedUrlOptions): Promise<string>;
}

const KEY_PATTERN = /^[a-z0-9][a-z0-9/_.-]{0,511}$/i;

export function assertSafeKey(key: string): void {
  if (!KEY_PATTERN.test(key) || key.includes("..") || key.includes("//")) {
    throw new Error("Invalid storage key");
  }
}
