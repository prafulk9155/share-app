"use client";

import { toast } from "sonner";
import { MAX_ATTACHMENTS_PER_MESSAGE } from "@/lib/constants";
import { formatBytes } from "@/lib/format";
import type { StagedFile } from "./outbox";

/** Client-side pre-check only; the server re-validates every upload. */
export const CLIENT_MAX_FILE_SIZE = Number(process.env.NEXT_PUBLIC_MAX_FILE_SIZE) || 25 * 1024 * 1024;

const PREVIEWABLE = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"]);
const BLOCKED_EXTENSIONS = /\.(exe|msi|bat|cmd|com|scr|ps1|sh|js|jar|apk|dll|vbs|html?|svg)$/i;

function imageSize(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export async function stageFiles(files: File[], alreadyStaged: number): Promise<StagedFile[]> {
  const room = MAX_ATTACHMENTS_PER_MESSAGE - alreadyStaged;
  if (room <= 0) {
    toast.error(`You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message`);
    return [];
  }
  if (files.length > room) toast.warning(`Only the first ${room} file${room === 1 ? "" : "s"} were added`);

  const staged: StagedFile[] = [];
  for (const file of files.slice(0, room)) {
    if (file.size === 0) {
      toast.error(`${file.name} is empty`);
      continue;
    }
    if (file.size > CLIENT_MAX_FILE_SIZE) {
      toast.error(`${file.name} is too large (max ${formatBytes(CLIENT_MAX_FILE_SIZE)})`);
      continue;
    }
    if (BLOCKED_EXTENSIONS.test(file.name)) {
      toast.error(`${file.name}: this file type isn't supported`);
      continue;
    }
    const isImage = PREVIEWABLE.has(file.type);
    const previewUrl = isImage ? URL.createObjectURL(file) : null;
    const size = previewUrl ? await imageSize(previewUrl) : null;
    staged.push({
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      file,
      kind: isImage && size ? "image" : "file",
      previewUrl,
      width: size?.width ?? null,
      height: size?.height ?? null,
    });
  }
  return staged;
}

export function releaseStaged(files: StagedFile[]) {
  files.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl));
}
