"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ChevronDown,
  Expand,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  MonitorUp,
  PictureInPicture2,
  PhoneOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import type { ScreenShareRole, ScreenShareStatus } from "@/hooks/useScreenShare";

export function ScreenShareViewer({
  role,
  status,
  stream,
  peerName,
  isAudioMuted,
  isMinimized,
  onToggleMinimize,
  onToggleAudio,
  onStop,
}: {
  role: ScreenShareRole;
  status: ScreenShareStatus;
  stream: MediaStream | null;
  peerName: string;
  isAudioMuted: boolean;
  isMinimized: boolean;
  onToggleMinimize: () => void;
  onToggleAudio: () => void;
  onStop: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [autoMutedByBrowser, setAutoMutedByBrowser] = useState(false);

  const pipSupported = typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled);
  const isSharer = role === "sharer";
  const isConnecting = status === "requesting" || status === "connecting";

  // Attach stream and attempt playback safely handling browser autoplay policies
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;

    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }

    video.play().catch(() => {
      // Browser autoplay policy blocked unmuted audio: fallback to muted playback
      if (!isSharer && video) {
        video.muted = true;
        setAutoMutedByBrowser(true);
        video.play().catch(() => {});
      }
    });
  }, [stream, isSharer]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore
    }
  };

  const togglePiP = async () => {
    if (!videoRef.current) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await videoRef.current.requestPictureInPicture();
      }
    } catch {
      // ignore
    }
  };

  const handleUnmute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    setAutoMutedByBrowser(false);
    void video.play().catch(() => {});
  };

  if (status === "idle") return null;

  return (
    <AnimatePresence>
      <motion.div
        ref={containerRef}
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 15 }}
        transition={{ duration: 0.2 }}
        className={
          isMinimized
            ? "fixed bottom-5 right-5 z-40 flex w-80 sm:w-96 flex-col overflow-hidden rounded-2xl border border-border/80 bg-background/95 shadow-2xl backdrop-blur-lg"
            : "fixed inset-3 sm:inset-6 z-40 flex flex-col overflow-hidden rounded-2xl border border-border/80 bg-background/95 shadow-2xl backdrop-blur-xl"
        }
      >
        {/* Top Header Bar */}
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-border/50 bg-panel/70 px-3 py-2 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex size-2.5 rounded-full bg-red-500" />
            </span>
            <div className="flex items-center gap-1.5 text-xs font-semibold sm:text-sm">
              {isSharer ? (
                <>
                  <MonitorUp className="size-4 text-primary" />
                  <span>Sharing your screen</span>
                </>
              ) : (
                <>
                  <Monitor className="size-4 text-primary" />
                  <span>{peerName}&apos;s screen</span>
                </>
              )}
            </div>
            {isConnecting && (
              <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-500">
                {status === "requesting" ? "Waiting for accept…" : "Connecting…"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <Hint label={isMinimized ? "Expand viewer" : "Minimize to floating dock"}>
              <Button variant="ghost" size="icon-sm" onClick={onToggleMinimize} className="size-8">
                {isMinimized ? <Expand className="size-4" /> : <ChevronDown className="size-4" />}
              </Button>
            </Hint>

            {!isMinimized && (
              <Hint label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}>
                <Button variant="ghost" size="icon-sm" onClick={toggleFullscreen} className="size-8">
                  {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
                </Button>
              </Hint>
            )}

            <Hint label="Stop sharing">
              <Button
                variant="destructive"
                size="sm"
                onClick={onStop}
                className="h-8 gap-1.5 px-2.5 text-xs font-semibold shadow-sm"
              >
                <PhoneOff className="size-3.5" />
                <span className="hidden sm:inline">Stop</span>
              </Button>
            </Hint>
          </div>
        </div>

        {/* Video Canvas Container */}
        <div
          className={`relative flex items-center justify-center bg-black/95 overflow-hidden ${
            isMinimized ? "h-52 w-full" : "flex-1 w-full"
          }`}
        >
          {(!stream || !isVideoPlaying) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-muted-foreground z-10 bg-black/90">
              <Loader2 className="size-8 animate-spin text-primary" />
              <p className="text-sm font-medium">
                {status === "requesting"
                  ? `Asking ${peerName} to view your screen…`
                  : isSharer
                  ? "Loading screen capture…"
                  : "Receiving screen stream from " + peerName + "…"}
              </p>
            </div>
          )}

          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={isSharer || autoMutedByBrowser}
            onLoadedMetadata={(e) => {
              void (e.target as HTMLVideoElement).play().catch(() => {});
            }}
            onCanPlay={(e) => {
              void (e.target as HTMLVideoElement).play().catch(() => {});
            }}
            onPlaying={() => setIsVideoPlaying(true)}
            className="h-full w-full object-contain rounded-lg"
          />

          {/* Autoplay muted banner (if browser muted audio on start) */}
          {autoMutedByBrowser && !isSharer && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full border border-amber-500/20 bg-background/90 px-3 py-1 shadow-lg backdrop-blur-md">
              <span className="text-xs text-muted-foreground">Audio muted by browser</span>
              <Button size="sm" variant="outline" onClick={handleUnmute} className="h-6 px-2 text-xs font-semibold">
                <Volume2 className="size-3 mr-1" /> Unmute
              </Button>
            </div>
          )}

          {/* Floating overlay bottom controls (when expanded) */}
          {!isMinimized && (
            <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 bg-black/75 px-4 py-1.5 shadow-xl backdrop-blur-md z-20">
              <Hint label={isAudioMuted ? "Unmute audio" : "Mute audio"}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={onToggleAudio}
                  className="size-8 rounded-full text-white/90 hover:bg-white/20 hover:text-white"
                >
                  {isAudioMuted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                </Button>
              </Hint>

              {pipSupported && (
                <Hint label="Picture in Picture">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={togglePiP}
                    className="size-8 rounded-full text-white/90 hover:bg-white/20 hover:text-white"
                  >
                    <PictureInPicture2 className="size-4" />
                  </Button>
                </Hint>
              )}

              <Hint label={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={toggleFullscreen}
                  className="size-8 rounded-full text-white/90 hover:bg-white/20 hover:text-white"
                >
                  {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
                </Button>
              </Hint>

              <div className="mx-1 h-4 w-px bg-white/20" />

              <Button
                variant="destructive"
                size="sm"
                onClick={onStop}
                className="h-8 gap-1.5 rounded-full px-3 text-xs font-semibold"
              >
                <PhoneOff className="size-3.5" /> Stop Sharing
              </Button>
            </div>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
