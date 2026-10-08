"use client";

import { useState } from "react";
import { Download, File, FileArchive, FileAudio, FileSpreadsheet, FileText, FileVideo, Loader2, Presentation } from "lucide-react";
import { toast } from "sonner";
import type { RenderAttachment } from "@/hooks/useE2EE";
import { useStore } from "@/lib/client/store";
import { uploadStore } from "@/lib/client/stores";
import { formatBytes, middleTruncate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { downloadEncryptedFile } from "@/lib/e2ee/client";

/** Icon for a file, chosen from its type and extension. */
export function FileTypeIcon({ mimeType, name, className }: { mimeType: string; name: string; className?: string }) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (mimeType === "application/pdf" || ["doc", "docx", "odt", "rtf", "txt", "md"].includes(ext)) return <FileText className={className} />;
  if (["xls", "xlsx", "ods", "csv", "tsv"].includes(ext)) return <FileSpreadsheet className={className} />;
  if (["ppt", "pptx", "odp"].includes(ext)) return <Presentation className={className} />;
  if (["zip", "7z", "rar", "gz", "tgz", "tar"].includes(ext)) return <FileArchive className={className} />;
  if (mimeType.startsWith("audio/")) return <FileAudio className={className} />;
  if (mimeType.startsWith("video/")) return <FileVideo className={className} />;
  return <File className={className} />;
}

/** Download control: encrypted files are fetched and decrypted in the browser first. */
export function DownloadButton({ file, className }: { file: RenderAttachment; className?: string }) {
  const [busy, setBusy] = useState(false);
  const label = `Download ${file.name}`;
  if (!file.enc) {
    return (
      <a href={`${file.url}?download=1`} download={file.name} aria-label={label} className={className}>
        <Download className="size-4" />
      </a>
    );
  }
  const enc = file.enc;
  return (
    <button
      type="button"
      aria-label={label}
      disabled={busy}
      className={className}
      onClick={() => {
        setBusy(true);
        downloadEncryptedFile({ fileId: enc.fileId, key: enc.key, iv: enc.iv, name: file.name, mime: file.mime, size: file.size, kind: file.kind })
          .catch(() => toast.error("Couldn't decrypt this file"))
          .finally(() => setBusy(false));
      }}
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
    </button>
  );
}

/** Document card: name, size, type and a download button. */
export function FileMessage({
  file,
  clientId,
  pending,
  mine,
}: {
  file: RenderAttachment;
  clientId: string | null;
  pending: boolean;
  mine: boolean;
}) {
  const progress = useStore(uploadStore, (s) => (clientId && pending ? (s[clientId]?.files[file.id.replace(/^local:/, "")] ?? 0) : null));
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toUpperCase() : "FILE";

  return (
    <div
      className={cn(
        "flex w-[min(300px,100%)] items-center gap-3 rounded-xl border p-2.5",
        mine ? "border-white/15 bg-white/10" : "border-border bg-background/60",
      )}
    >
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-lg",
          mine ? "bg-white/15 text-bubble-mine-foreground" : "bg-primary-soft text-primary",
        )}
      >
        <FileTypeIcon mimeType={file.mime} name={file.name} className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium" title={file.name}>
          {middleTruncate(file.name, 34)}
        </span>
        {progress !== null ? (
          <span className="mt-1 block">
            <span className="block h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
              <span className="block h-full rounded-full bg-current transition-[width] duration-200" style={{ width: `${Math.round(progress * 100)}%` }} />
            </span>
            <span className="mt-1 block text-xs opacity-80">Uploading… {Math.round(progress * 100)}%</span>
          </span>
        ) : (
          <span className={cn("block text-xs", mine ? "opacity-80" : "text-muted-foreground")}>
            {formatBytes(file.size)} · {ext}
          </span>
        )}
      </span>
      {progress === null && (
        <DownloadButton
          file={file}
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-full transition-colors",
            mine ? "hover:bg-white/15" : "text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        />
      )}
    </div>
  );
}
