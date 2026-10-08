/**
 * Copies files from local development storage (LOCAL_STORAGE_DIR) into the
 * configured object storage (e.g. Cloudflare R2) under the same keys.
 *
 *   npm run storage:copy-local
 *
 * Storage keys are provider-independent, so existing MongoDB records keep
 * working after switching STORAGE_PROVIDER. Non-destructive: local files are
 * left in place and nothing is deleted. Safe to re-run.
 */
import "../src/lib/server/bootstrap";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { getEnv } from "@/lib/config/env";
import { getStorage } from "@/lib/storage";

const CONTENT_TYPES: Record<string, string> = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  avif: "image/avif",
  pdf: "application/pdf",
  zip: "application/zip",
  txt: "text/plain",
};

async function* walk(dir: string): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.isFile() && !entry.name.endsWith(".tmp")) yield full;
  }
}

async function main() {
  const env = getEnv();
  const storage = getStorage();
  if (storage.provider === "local") throw new Error("STORAGE_PROVIDER is local — set it to r2 (or s3) first");
  const root = path.resolve(env.LOCAL_STORAGE_DIR);
  let copied = 0;
  for await (const file of walk(root)) {
    const key = path.relative(root, file).split(path.sep).join("/");
    const ext = key.split(".").pop()?.toLowerCase() ?? "";
    await storage.upload(key, await readFile(file), { contentType: CONTENT_TYPES[ext] ?? "application/octet-stream" });
    copied += 1;
    console.log(`✔ ${key}`);
  }
  console.log(`Copied ${copied} file(s) to ${storage.provider}. Local files were left in place.`);
}

main().catch((err) => {
  console.error(`✘ copy failed: ${(err as Error).message}`);
  process.exit(1);
});
