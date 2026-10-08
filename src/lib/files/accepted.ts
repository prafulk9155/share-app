/**
 * File extensions the upload picker offers (client-safe; no server imports).
 * The server-side validator in ./validation.ts is the source of truth and a
 * unit test keeps the two lists in sync.
 */
export const ACCEPTED_EXTENSIONS = [
  "jpg", "jpeg", "png", "gif", "webp", "avif",
  "pdf", "rtf", "docx", "xlsx", "pptx", "odt", "ods", "odp", "epub",
  "zip", "7z", "rar", "gz", "tgz", "tar",
  "heic", "heif", "bmp", "tif", "tiff", "psd",
  "mp3", "wav", "ogg", "oga", "m4a", "aac", "flac",
  "mp4", "m4v", "webm", "mov", "mkv",
  "doc", "xls", "ppt",
  "txt", "log", "md", "csv", "tsv", "json",
] as const;
