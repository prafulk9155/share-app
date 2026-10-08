import { fileTypeFromBuffer } from "file-type";
import type { AttachmentKind } from "@/types";

/**
 * Server-side upload validation. The client-supplied MIME type and filename
 * are never trusted: the type is detected from the file's magic bytes, and
 * the name is only used (sanitized) for display and downloads.
 */

interface AllowedType {
  extensions: string[];
  kind: AttachmentKind;
}

/** Raster images we can preview and thumbnail. (SVG is excluded: it can carry script.) */
const IMAGE_TYPES: Record<string, AllowedType> = {
  "image/jpeg": { extensions: ["jpg", "jpeg"], kind: "image" },
  "image/png": { extensions: ["png"], kind: "image" },
  "image/gif": { extensions: ["gif"], kind: "image" },
  "image/webp": { extensions: ["webp"], kind: "image" },
  "image/avif": { extensions: ["avif"], kind: "image" },
};

const DOCUMENT_TYPES: Record<string, AllowedType> = {
  "application/pdf": { extensions: ["pdf"], kind: "file" },
  "application/rtf": { extensions: ["rtf"], kind: "file" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { extensions: ["docx"], kind: "file" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { extensions: ["xlsx"], kind: "file" },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": { extensions: ["pptx"], kind: "file" },
  "application/vnd.oasis.opendocument.text": { extensions: ["odt"], kind: "file" },
  "application/vnd.oasis.opendocument.spreadsheet": { extensions: ["ods"], kind: "file" },
  "application/vnd.oasis.opendocument.presentation": { extensions: ["odp"], kind: "file" },
  "application/epub+zip": { extensions: ["epub"], kind: "file" },
  "application/zip": { extensions: ["zip"], kind: "file" },
  "application/x-7z-compressed": { extensions: ["7z"], kind: "file" },
  "application/x-rar-compressed": { extensions: ["rar"], kind: "file" },
  "application/gzip": { extensions: ["gz", "tgz"], kind: "file" },
  "application/x-tar": { extensions: ["tar"], kind: "file" },
  "image/heic": { extensions: ["heic"], kind: "file" },
  "image/heif": { extensions: ["heif"], kind: "file" },
  "image/bmp": { extensions: ["bmp"], kind: "file" },
  "image/tiff": { extensions: ["tif", "tiff"], kind: "file" },
  "image/vnd.adobe.photoshop": { extensions: ["psd"], kind: "file" },
  "audio/mpeg": { extensions: ["mp3"], kind: "file" },
  "audio/wav": { extensions: ["wav"], kind: "file" },
  "audio/ogg": { extensions: ["ogg", "oga"], kind: "file" },
  "audio/mp4": { extensions: ["m4a"], kind: "file" },
  "audio/x-m4a": { extensions: ["m4a"], kind: "file" },
  "audio/aac": { extensions: ["aac"], kind: "file" },
  "audio/flac": { extensions: ["flac"], kind: "file" },
  "video/mp4": { extensions: ["mp4", "m4v"], kind: "file" },
  "video/webm": { extensions: ["webm"], kind: "file" },
  "video/quicktime": { extensions: ["mov"], kind: "file" },
  "video/x-matroska": { extensions: ["mkv"], kind: "file" },
  "video/matroska": { extensions: ["mkv"], kind: "file" },
};

/** Legacy Office formats share the CFB container; the extension disambiguates. */
const CFB_TYPES: Record<string, string> = {
  doc: "application/msword",
  xls: "application/vnd.ms-excel",
  ppt: "application/vnd.ms-powerpoint",
};

/** Plain-text formats have no magic bytes; accepted only if the content is clean UTF-8. */
const TEXT_TYPES: Record<string, string> = {
  txt: "text/plain",
  log: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  json: "application/json",
};

export const IMAGE_MIME_TYPES = new Set(Object.keys(IMAGE_TYPES));

export const ACCEPTED_EXTENSIONS = [
  ...new Set([
    ...Object.values(IMAGE_TYPES).flatMap((t) => t.extensions),
    ...Object.values(DOCUMENT_TYPES).flatMap((t) => t.extensions),
    ...Object.keys(CFB_TYPES),
    ...Object.keys(TEXT_TYPES),
  ]),
];

export interface ValidatedFile {
  mimeType: string;
  extension: string;
  kind: AttachmentKind;
  /** Sanitized display name, guaranteed to end in `extension`. */
  safeName: string;
}

export type FileRejection = "empty" | "too_large" | "unsupported";

export class FileValidationError extends Error {
  constructor(
    readonly reason: FileRejection,
    message: string,
  ) {
    super(message);
  }
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** Strips paths, control characters and reserved characters from a filename. */
export function sanitizeFilename(raw: string, fallback = "file"): string {
  const base = (raw ?? "").normalize("NFC").split(/[\\/]/).pop() ?? "";
  let name = base
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "") // bidi overrides (e.g. "gpj.exe" spoofing)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, "");
  if (!name || WINDOWS_RESERVED.test(name.split(".")[0] ?? "")) name = fallback;
  if (name.length > 120) {
    const dot = name.lastIndexOf(".");
    const ext = dot > 0 && name.length - dot <= 10 ? name.slice(dot) : "";
    name = name.slice(0, 120 - ext.length) + ext;
  }
  return name;
}

export function getExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function withExtension(name: string, extension: string, allowed: string[]): string {
  const current = getExtension(name);
  if (allowed.includes(current)) return name;
  return `${name}.${extension}`;
}

function isCleanUtf8Text(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, 1024 * 1024));
  if (sample.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(sample);
    return true;
  } catch {
    // A truncated multi-byte sequence at the sample boundary is acceptable.
    if (sample.length < buffer.length) {
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(sample.subarray(0, sample.length - 4));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

export async function validateUpload(buffer: Buffer, originalName: string, maxSize: number): Promise<ValidatedFile> {
  if (buffer.length === 0) throw new FileValidationError("empty", "The file is empty");
  if (buffer.length > maxSize) {
    throw new FileValidationError("too_large", `Files can be at most ${Math.floor(maxSize / (1024 * 1024))} MB`);
  }

  const name = sanitizeFilename(originalName);
  const claimedExt = getExtension(name);
  const detected = await fileTypeFromBuffer(buffer);

  if (detected) {
    const image = IMAGE_TYPES[detected.mime];
    const document = DOCUMENT_TYPES[detected.mime];
    const allowed = image ?? document;
    if (allowed) {
      const extension = allowed.extensions.includes(claimedExt) ? claimedExt : allowed.extensions[0]!;
      return {
        mimeType: detected.mime,
        extension,
        kind: allowed.kind,
        safeName: withExtension(name, extension, allowed.extensions),
      };
    }
    if (detected.mime === "application/x-cfb" && CFB_TYPES[claimedExt]) {
      return { mimeType: CFB_TYPES[claimedExt]!, extension: claimedExt, kind: "file", safeName: name };
    }
    throw new FileValidationError("unsupported", "This file type isn't supported");
  }

  const textMime = TEXT_TYPES[claimedExt];
  if (textMime && isCleanUtf8Text(buffer)) {
    return { mimeType: textMime, extension: claimedExt, kind: "file", safeName: name };
  }

  throw new FileValidationError("unsupported", "This file type isn't supported");
}

/** RFC 6266 Content-Disposition with an ASCII fallback and UTF-8 filename*. */
export function contentDisposition(type: "inline" | "attachment", filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
