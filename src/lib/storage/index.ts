import { getEnv, getR2Endpoint } from "@/lib/config/env";
import { singleton } from "@/lib/global";
import { LocalFileStorage } from "./local";
import { S3FileStorage } from "./s3";
import type { FileStorageService } from "./types";

export type { FileStorageService, SignedUrlOptions } from "./types";

/** Storage provider selected by STORAGE_PROVIDER (local | r2 | s3). */
export function getStorage(): FileStorageService {
  return singleton<FileStorageService>("storage", () => {
    const env = getEnv();
    if (env.STORAGE_PROVIDER === "r2") {
      // Cloudflare R2 speaks the S3 API: same client, R2 endpoint, region "auto".
      return new S3FileStorage({
        provider: "r2",
        bucket: env.R2_BUCKET!,
        region: "auto",
        accessKeyId: env.R2_ACCESS_KEY_ID!,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
        endpoint: getR2Endpoint(env),
        // Path-style keeps signed URLs on the account endpoint origin (one CSP entry).
        forcePathStyle: true,
      });
    }
    if (env.STORAGE_PROVIDER === "s3") {
      return new S3FileStorage({
        provider: "s3",
        bucket: env.S3_BUCKET!,
        region: env.S3_REGION,
        accessKeyId: env.S3_ACCESS_KEY!,
        secretAccessKey: env.S3_SECRET_KEY!,
        endpoint: env.S3_ENDPOINT,
        forcePathStyle: env.S3_FORCE_PATH_STYLE,
      });
    }
    return new LocalFileStorage(env.LOCAL_STORAGE_DIR);
  });
}
