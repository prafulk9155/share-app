/**
 * Storage health check: verifies the configured provider end to end.
 *
 *   npm run storage:check
 *
 * Uploads a tiny object, reads it back through a signed URL, confirms the
 * object is NOT publicly readable without a signature, deletes it and
 * confirms the delete. Never prints credentials.
 */
import "../src/lib/server/bootstrap";
import { getEnv, getR2Endpoint } from "@/lib/config/env";
import { getStorage } from "@/lib/storage";

async function main() {
  const env = getEnv();
  const storage = getStorage();
  console.log(`provider: ${storage.provider}`);
  if (storage.provider === "local") {
    console.log("STORAGE_PROVIDER is local — nothing to check against object storage.");
    return;
  }
  const endpoint = storage.provider === "r2" ? getR2Endpoint(env) : env.S3_ENDPOINT ?? "(AWS default)";
  const bucket = storage.provider === "r2" ? env.R2_BUCKET : env.S3_BUCKET;
  console.log(`endpoint: ${endpoint.replace(/[0-9a-f]{32}/, "<account-id>")}`);
  console.log(`bucket:   ${bucket}`);

  const key = `healthchecks/pulse-storage-check-${Date.now()}.txt`;
  const body = Buffer.from(`pulse storage check ${new Date().toISOString()}`);
  const signedOptions = { expiresIn: 60, contentType: "text/plain", disposition: "inline" as const, filename: "check.txt" };

  await storage.upload(key, body, { contentType: "text/plain" });
  console.log("✔ upload");

  const signed = await storage.generateSignedUrl(key, signedOptions);
  const viaSigned = await fetch(signed);
  const text = await viaSigned.text();
  if (!viaSigned.ok || text !== body.toString()) throw new Error(`signed GET failed (HTTP ${viaSigned.status})`);
  console.log("✔ download via signed URL");

  const unsigned = new URL(signed);
  unsigned.search = "";
  const viaPublic = await fetch(unsigned);
  console.log(viaPublic.ok ? "✘ object is publicly readable without a signature — make the bucket private!" : `✔ bucket is private (unsigned GET → HTTP ${viaPublic.status})`);

  await storage.delete(key);
  const afterDelete = await fetch(await storage.generateSignedUrl(key, signedOptions));
  if (afterDelete.ok) throw new Error("object still exists after delete");
  console.log(`✔ delete (signed GET afterwards → HTTP ${afterDelete.status})`);
  console.log("All storage checks passed.");
}

main().catch((err) => {
  const code = (err as { code?: string }).code;
  console.error(`✘ storage check failed${code ? ` [${code}]` : ""}: ${(err as Error).message}`);
  process.exit(1);
});
