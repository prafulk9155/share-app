import { createReadStream } from "node:fs";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { signValue, verifySignature } from "@/lib/auth/tokens";
import { assertSafeKey, type DownloadResult, type FileStorageService, type SignedUrlOptions, type UploadOptions } from "./types";

/**
 * Stores objects on the local filesystem. Signed URLs point at
 * /api/storage/local, which verifies an HMAC signature before streaming.
 * Suitable for development or a single-node deployment with a persistent
 * volume.
 */
export class LocalFileStorage implements FileStorageService {
  readonly provider = "local" as const;
  private readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  private resolve(key: string): string {
    assertSafeKey(key);
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error("Invalid storage key");
    return full;
  }

  async upload(key: string, body: Buffer, _options: UploadOptions): Promise<void> {
    const target = this.resolve(key);
    await mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temp, body);
    await rename(temp, target);
  }

  async download(key: string): Promise<DownloadResult> {
    const target = this.resolve(key);
    const info = await stat(target);
    return { stream: createReadStream(target), size: info.size };
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }

  async generateSignedUrl(key: string, options: SignedUrlOptions): Promise<string> {
    assertSafeKey(key);
    const params = {
      key,
      exp: String(Math.floor(Date.now() / 1000) + options.expiresIn),
      ct: options.contentType,
      cd: options.disposition,
      fn: options.filename,
    };
    const sig = signValue(LocalFileStorage.canonical(params));
    const query = new URLSearchParams({ ...params, sig });
    return `/api/storage/local?${query.toString()}`;
  }

  static canonical(params: { key: string; exp: string; ct: string; cd: string; fn: string }): string {
    return [params.key, params.exp, params.ct, params.cd, params.fn].join("\n");
  }

  /** Validates a signed URL's query and returns its parameters, or null. */
  static verify(query: URLSearchParams): { key: string; contentType: string; disposition: "inline" | "attachment"; filename: string } | null {
    const key = query.get("key");
    const exp = query.get("exp");
    const ct = query.get("ct");
    const cd = query.get("cd");
    const fn = query.get("fn");
    const sig = query.get("sig");
    if (!key || !exp || !ct || !cd || !fn || !sig) return null;
    if (cd !== "inline" && cd !== "attachment") return null;
    if (Number(exp) < Math.floor(Date.now() / 1000)) return null;
    if (!verifySignature(LocalFileStorage.canonical({ key, exp, ct, cd, fn }), sig)) return null;
    return { key, contentType: ct, disposition: cd, filename: fn };
  }
}
