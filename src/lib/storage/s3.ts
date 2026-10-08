import type { Readable } from "node:stream";
import type { S3Client } from "@aws-sdk/client-s3";
import { AppError, type ErrorCode } from "@/lib/errors";
import { contentDisposition } from "@/lib/files/validation";
import { logger } from "@/lib/logger";
import { assertSafeKey, type DownloadResult, type FileStorageService, type SignedUrlOptions, type UploadOptions } from "./types";

export interface S3StorageConfig {
  /** "r2" for Cloudflare R2, "s3" for AWS S3 / MinIO. Only affects client options and error codes. */
  provider: "r2" | "s3";
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint?: string;
  forcePathStyle?: boolean;
}

type StorageOperation = "UPLOAD" | "DOWNLOAD" | "DELETE" | "SIGNING";

/**
 * Wraps provider errors: the raw SDK/Cloudflare error is logged server-side,
 * clients only ever see a generic message and a stable code.
 */
class StorageError extends AppError {
  constructor(code: ErrorCode) {
    super(code, "File storage is temporarily unavailable", 502);
  }
}

/**
 * S3-compatible storage — Cloudflare R2 (STORAGE_PROVIDER=r2) or AWS S3 /
 * MinIO (STORAGE_PROVIDER=s3). The AWS SDK is loaded lazily so local
 * development does not pay for it.
 */
export class S3FileStorage implements FileStorageService {
  readonly provider: "r2" | "s3";
  private client: Promise<S3Client> | null = null;

  constructor(private readonly config: S3StorageConfig) {
    this.provider = config.provider;
  }

  private getClient(): Promise<S3Client> {
    this.client ??= import("@aws-sdk/client-s3").then(
      ({ S3Client }) =>
        new S3Client({
          region: this.config.region,
          endpoint: this.config.endpoint,
          forcePathStyle: this.config.forcePathStyle,
          credentials: { accessKeyId: this.config.accessKeyId, secretAccessKey: this.config.secretAccessKey },
          // R2 compatibility: only send/validate checksums when an operation requires them.
          ...(this.config.provider === "r2"
            ? { requestChecksumCalculation: "WHEN_REQUIRED" as const, responseChecksumValidation: "WHEN_REQUIRED" as const }
            : {}),
        }),
    );
    return this.client;
  }

  private async run<T>(operation: StorageOperation, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      const code = `${this.provider.toUpperCase()}_${operation}_FAILED` as ErrorCode;
      logger.error({ err, event: "storage.error", provider: this.provider, operation, code }, "object storage operation failed");
      throw new StorageError(code);
    }
  }

  async upload(key: string, body: Buffer, options: UploadOptions): Promise<void> {
    assertSafeKey(key);
    await this.run("UPLOAD", async () => {
      const [{ PutObjectCommand }, client] = await Promise.all([import("@aws-sdk/client-s3"), this.getClient()]);
      await client.send(
        new PutObjectCommand({
          Bucket: this.config.bucket,
          Key: key,
          Body: body,
          ContentType: options.contentType,
          ContentLength: body.length,
        }),
      );
    });
  }

  async download(key: string): Promise<DownloadResult> {
    assertSafeKey(key);
    return this.run("DOWNLOAD", async () => {
      const [{ GetObjectCommand }, client] = await Promise.all([import("@aws-sdk/client-s3"), this.getClient()]);
      const result = await client.send(new GetObjectCommand({ Bucket: this.config.bucket, Key: key }));
      return { stream: result.Body as Readable, size: result.ContentLength ?? 0 };
    });
  }

  async delete(key: string): Promise<void> {
    assertSafeKey(key);
    await this.run("DELETE", async () => {
      const [{ DeleteObjectCommand }, client] = await Promise.all([import("@aws-sdk/client-s3"), this.getClient()]);
      await client.send(new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }));
    });
  }

  /** Temporary, private-object URL. The bucket itself is never made public. */
  async generateSignedUrl(key: string, options: SignedUrlOptions): Promise<string> {
    assertSafeKey(key);
    return this.run("SIGNING", async () => {
      const [{ GetObjectCommand }, { getSignedUrl }, client] = await Promise.all([
        import("@aws-sdk/client-s3"),
        import("@aws-sdk/s3-request-presigner"),
        this.getClient(),
      ]);
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: this.config.bucket,
          Key: key,
          ResponseContentType: options.contentType,
          ResponseContentDisposition: contentDisposition(options.disposition, options.filename),
          ResponseCacheControl: "private, max-age=3600",
        }),
        { expiresIn: options.expiresIn },
      );
    });
  }
}
