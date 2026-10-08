"use client";

import { Download, File, FileArchive, FileAudio, FileSpreadsheet, FileText, FileVideo, Presentation } from "lucide-react";
import { useStore } from "@/lib/client/store";
import { uploadStore } from "@/lib/client/stores";
import { formatBytes, middleTruncate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AttachmentDTO } from "@/types";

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

/** Document card: name, size, type and a download button. */
export function FileMessage({
  file,
  clientId,
  pending,
  mine,
}: {
  file: AttachmentDTO;
  clientId: string | null;
  pending: boolean;
  mine: boolean;
}) {
  const progress = useStore(uploadStore, (s) => (clientId && pending ? (s[clientId]?.files[file.fileId.replace(/^local:/, "")] ?? 0) : null));
  const ext = file.originalName.includes(".") ? file.originalName.split(".").pop()!.toUpperCase() : "FILE";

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
        <FileTypeIcon mimeType={file.mimeType} name={file.originalName} className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium" title={file.originalName}>
          {middleTruncate(file.originalName, 34)}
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
        <a
          href={`${file.url}?download=1`}
          download={file.originalName}
          aria-label={`Download ${file.originalName}`}
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-full transition-colors",
            mine ? "hover:bg-white/15" : "text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          <Download className="size-4" />
        </a>
      )}
    </div>
  );
}
