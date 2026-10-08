"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";
import { useDecryptedUrl, type RenderAttachment } from "@/hooks/useE2EE";
import { useStore } from "@/lib/client/store";
import { uploadStore } from "@/lib/client/stores";
import { decryptedFileUrl } from "@/lib/e2ee/client";
import { cn } from "@/lib/utils";
import type { ViewerImage } from "./ImageViewer";

const MAX_W = 300;
const MAX_H = 340;

function fit(width: number | null, height: number | null) {
  if (!width || !height) return { width: MAX_W, height: 220 };
  const scale = Math.min(1, MAX_W / width, MAX_H / height);
  return { width: Math.max(120, Math.round(width * scale)), height: Math.max(80, Math.round(height * scale)) };
}

/** Viewer entries; encrypted originals are decrypted only when opened. */
export function toViewerImages(images: RenderAttachment[]): ViewerImage[] {
  return images.map((a) => {
    const enc = a.enc;
    return {
      key: a.id,
      name: a.name,
      size: a.size,
      url: enc ? null : (a.url ?? null),
      thumbnailUrl: enc ? null : (a.thumbnailUrl ?? a.url ?? null),
      resolveUrl: enc ? () => decryptedFileUrl(enc.fileId, enc.key, enc.iv, a.mime) : undefined,
      resolveThumbnail: enc?.thumb ? () => decryptedFileUrl(enc.thumb!.fileId, enc.key, enc.thumb!.iv, "image/webp") : undefined,
    };
  });
}

function ProgressRing({ value }: { value: number }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/35" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <svg viewBox="0 0 44 44" className="size-12 -rotate-90">
        <circle cx="22" cy="22" r={r} fill="none" stroke="white" strokeOpacity="0.3" strokeWidth="3" />
        <circle cx="22" cy="22" r={r} fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value)} className="transition-[stroke-dashoffset] duration-200" />
      </svg>
      <span className="absolute text-[11px] font-semibold text-white">{Math.round(value * 100)}%</span>
    </div>
  );
}

/** Thumbnail source: decrypted locally for encrypted files, a URL otherwise. */
export function useThumbnailSrc(attachment: RenderAttachment): { src: string | null; failed: boolean } {
  const enc = attachment.enc;
  const decrypted = useDecryptedUrl(
    enc
      ? enc.thumb
        ? { fileId: enc.thumb.fileId, key: enc.key, iv: enc.thumb.iv, mime: "image/webp" }
        : { fileId: enc.fileId, key: enc.key, iv: enc.iv, mime: attachment.mime }
      : null,
  );
  return enc ? { src: decrypted.url, failed: decrypted.failed } : { src: attachment.thumbnailUrl ?? attachment.url ?? null, failed: false };
}

function Thumb({ attachment, className, style, onOpen, progress }: { attachment: RenderAttachment; className?: string; style?: React.CSSProperties; onOpen: () => void; progress: number | null }) {
  const [failed, setFailed] = useState(false);
  const thumbnail = useThumbnailSrc(attachment);
  const src = thumbnail.src;
  const broken = failed || thumbnail.failed;
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={progress !== null}
      className={cn("relative block overflow-hidden bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
      style={style}
      aria-label={`Open image ${attachment.name}`}
    >
      {broken ? (
        <span className="flex size-full items-center justify-center text-muted-foreground">
          <ImageOff className="size-6" />
        </span>
      ) : src ? (
        // eslint-disable-next-line @next/next/no-img-element -- decrypted object URLs / signed URLs
        <img
          src={src}
          alt={attachment.name}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className="size-full object-cover transition-transform duration-300 hover:scale-[1.02]"
        />
      ) : (
        <span className="block size-full animate-pulse bg-muted" aria-label="Decrypting image" />
      )}
      {progress !== null && <ProgressRing value={progress} />}
    </button>
  );
}

/** Image previews inside a message: thumbnails only — originals load in the viewer. */
export function ImageMessage({
  images,
  clientId,
  pending,
  onOpen,
}: {
  images: RenderAttachment[];
  clientId: string | null;
  pending: boolean;
  onOpen: (index: number) => void;
}) {
  const uploads = useStore(uploadStore, (s) => (clientId ? s[clientId]?.files : undefined));
  const progressFor = (a: RenderAttachment) => (pending ? (uploads?.[a.id.replace(/^local:/, "")] ?? 0) : null);

  if (images.length === 1) {
    const image = images[0]!;
    const size = fit(image.width, image.height);
    return (
      <Thumb
        attachment={image}
        onOpen={() => onOpen(0)}
        progress={progressFor(image)}
        className="max-w-full rounded-xl"
        style={{ width: size.width, aspectRatio: `${size.width} / ${size.height}` }}
      />
    );
  }

  const shown = images.slice(0, 4);
  const extra = images.length - shown.length;
  return (
    <div className="grid w-[min(300px,100%)] grid-cols-2 gap-1 overflow-hidden rounded-xl">
      {shown.map((image, index) => (
        <div key={image.id} className="relative aspect-square">
          <Thumb attachment={image} onOpen={() => onOpen(index)} progress={progressFor(image)} className="size-full" />
          {index === 3 && extra > 0 && (
            <button
              type="button"
              onClick={() => onOpen(3)}
              className="absolute inset-0 flex items-center justify-center bg-black/50 text-xl font-semibold text-white"
            >
              +{extra}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
