"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { ChevronLeft, ChevronRight, Download, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";

/** An image the viewer can show: a direct URL, or one resolved on demand (encrypted files). */
export interface ViewerImage {
  key: string;
  name: string;
  size: number;
  url: string | null;
  thumbnailUrl: string | null;
  resolveUrl?: () => Promise<string>;
  resolveThumbnail?: () => Promise<string>;
}

/** Resolves a lazily decrypted URL; plain URLs pass straight through. */
function useResolved(url: string | null, resolve?: () => Promise<string>): string | null {
  const [resolved, setResolved] = useState<string | null>(null);
  useEffect(() => {
    if (!resolve) return;
    let cancelled = false;
    resolve().then((u) => !cancelled && setResolved(u), () => undefined);
    return () => {
      cancelled = true;
    };
  }, [resolve]);
  return resolve ? resolved : url;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const toolButton =
  "flex size-10 items-center justify-center rounded-full text-white/85 transition hover:bg-white/10 hover:text-white disabled:opacity-40";

/** One image with its own zoom/pan state; remounted (and so reset) per image. */
function ViewerStage({
  image,
  count,
  position,
  onStep,
}: {
  image: ViewerImage;
  count: number;
  position: number;
  onStep: (step: number) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [loaded, setLoaded] = useState(false);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const src = useResolved(image.url, image.resolveUrl);
  const thumbSrc = useResolved(image.thumbnailUrl, image.resolveThumbnail);
  // Decrypted object URLs download directly; server URLs ask for an attachment response.
  const downloadHref = src ? (src.startsWith("blob:") ? src : `${src}?download=1`) : undefined;

  const reset = useCallback(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const zoomBy = useCallback((delta: number) => {
    setZoom((z) => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, +(z + delta).toFixed(2)));
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") onStep(1);
      else if (e.key === "ArrowLeft") onStep(-1);
      else if (e.key === "+" || e.key === "=") zoomBy(0.5);
      else if (e.key === "-") zoomBy(-0.5);
      else if (e.key === "0") reset();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStep, reset, zoomBy]);

  return (
    <>
      <div className="flex items-center justify-between gap-2 p-2 text-white sm:p-3">
        <div className="min-w-0 px-2">
          <DialogPrimitive.Title className="truncate text-sm font-medium">{image.name}</DialogPrimitive.Title>
          <p className="text-xs text-white/60">
            {formatBytes(image.size)}
            {count > 1 && ` · ${position + 1} of ${count}`}
          </p>
        </div>
        <div className="flex shrink-0 items-center">
          <button type="button" className={toolButton} onClick={() => zoomBy(-0.5)} disabled={zoom <= MIN_ZOOM} aria-label="Zoom out">
            <ZoomOut className="size-5" />
          </button>
          <span className="w-12 text-center text-xs text-white/70 tabular-nums">{Math.round(zoom * 100)}%</span>
          <button type="button" className={toolButton} onClick={() => zoomBy(0.5)} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in">
            <ZoomIn className="size-5" />
          </button>
          <button type="button" className={cn(toolButton, "hidden sm:flex")} onClick={reset} aria-label="Reset zoom">
            <RotateCcw className="size-5" />
          </button>
          <a href={downloadHref} download={image.name} className={toolButton} aria-label="Download" aria-disabled={!downloadHref}>
            <Download className="size-5" />
          </a>
          <DialogPrimitive.Close className={toolButton} aria-label="Close">
            <X className="size-5" />
          </DialogPrimitive.Close>
        </div>
      </div>

      <div
        className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden select-none"
        onWheel={(e) => zoomBy(e.deltaY < 0 ? 0.25 : -0.25)}
        onDoubleClick={() => (zoom > 1 ? reset() : setZoom(2.5))}
        onPointerDown={(e) => {
          if (zoom <= 1) return;
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
          setDragging(true);
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (!start) return;
          setOffset({ x: start.ox + (e.clientX - start.x) / zoom, y: start.oy + (e.clientY - start.y) / zoom });
        }}
        onPointerUp={() => {
          drag.current = null;
          setDragging(false);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
        }}
      >
        {!loaded && (thumbSrc ?? src) && (
          // Low-res thumbnail while the original loads (or decrypts).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={(thumbSrc ?? src)!} alt="" aria-hidden className="absolute max-h-full max-w-full object-contain opacity-60 blur-sm" />
        )}
        {!src && (
          <span className="absolute bottom-6 rounded-full bg-black/50 px-3 py-1 text-xs text-white/80">Decrypting…</span>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element -- authenticated signed URL */}
        {src && <img
          src={src}
          alt={image.name}
          draggable={false}
          onLoad={() => setLoaded(true)}
          className={cn(
            "relative max-h-full max-w-full object-contain transition-opacity",
            loaded ? "opacity-100" : "opacity-0",
            zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in",
          )}
          style={{
            transform: `scale(${zoom}) translate(${offset.x}px, ${offset.y}px)`,
            transition: dragging ? "none" : "transform 150ms ease-out",
          }}
        />}
        {count > 1 && (
          <>
            <button type="button" onClick={() => onStep(-1)} className={cn(toolButton, "absolute left-2 bg-black/40")} aria-label="Previous image">
              <ChevronLeft className="size-6" />
            </button>
            <button type="button" onClick={() => onStep(1)} className={cn(toolButton, "absolute right-2 bg-black/40")} aria-label="Next image">
              <ChevronRight className="size-6" />
            </button>
          </>
        )}
      </div>
    </>
  );
}

/** Full-screen image viewer with zoom (buttons, wheel, double-click), pan and download. */
export function ImageViewer({
  images,
  index,
  onIndexChange,
  onClose,
}: {
  images: ViewerImage[];
  index: number | null;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const open = index !== null && images.length > 0;
  const position = open ? Math.min(index, images.length - 1) : 0;
  const image = open ? images[position] : null;

  const step = useCallback(
    (delta: number) => {
      if (images.length < 2) return;
      onIndexChange((position + delta + images.length) % images.length);
    },
    [images.length, onIndexChange, position],
  );

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/90" />
        <DialogPrimitive.Content className="fixed inset-0 z-50 flex flex-col outline-none" aria-describedby={undefined}>
          {image && <ViewerStage key={image.key} image={image} count={images.length} position={position} onStep={step} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
