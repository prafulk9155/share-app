import type { NextRequest } from "next/server";
import { PayloadTooLargeError, ValidationError } from "@/lib/errors";

/** Overhead allowance for multipart boundaries and form fields. */
const MULTIPART_OVERHEAD = 64 * 1024;

export interface MultipartUpload {
  buffer: Buffer;
  name: string;
  fields: Record<string, string>;
}

function tooLarge(maxFileSize: number) {
  return new PayloadTooLargeError(`Files can be at most ${Math.floor(maxFileSize / (1024 * 1024))} MB`, "FILE_TOO_LARGE");
}

/**
 * Reads a multipart/form-data request with at most one file. The declared
 * length is checked before the body is buffered; the file's own size is
 * re-checked by the validator afterwards.
 */
export async function readMultipartForm(
  req: NextRequest,
  maxFileSize: number,
  fieldName = "file",
): Promise<{ file: { buffer: Buffer; name: string } | null; fields: Record<string, string> }> {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    throw new ValidationError("Expected multipart/form-data");
  }
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > maxFileSize + MULTIPART_OVERHEAD) throw tooLarge(maxFileSize);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ValidationError("Malformed upload");
  }
  const fields: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") fields[key] = value.slice(0, 4096);
  }
  const file = form.get(fieldName);
  if (!(file instanceof File) || file.size === 0) return { file: null, fields };
  if (file.size > maxFileSize) throw tooLarge(maxFileSize);
  return { file: { buffer: Buffer.from(await file.arrayBuffer()), name: file.name }, fields };
}

/** Single required file upload. */
export async function readMultipartFile(req: NextRequest, maxFileSize: number, fieldName = "file"): Promise<MultipartUpload> {
  const { file, fields } = await readMultipartForm(req, maxFileSize, fieldName);
  if (!file) throw new ValidationError("No file was uploaded");
  return { ...file, fields };
}
