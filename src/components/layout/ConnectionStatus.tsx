"use client";

import { Wifi, WifiOff } from "lucide-react";
import { Hint } from "@/components/ui/tooltip";
import { useSocket } from "@/hooks/useSocket";
import { cn } from "@/lib/utils";

const LABELS = {
  connecting: "Connecting…",
  connected: "Connected",
  reconnecting: "Reconnecting…",
  offline: "Offline",
} as const;

/** ● Connected / ○ Reconnecting… — chat state is kept while reconnecting. */
export function ConnectionStatus({ compact = false }: { compact?: boolean }) {
  const { status } = useSocket();
  const ok = status === "connected";
  const label = LABELS[status];

  const content = (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium",
        ok ? "border-border text-muted-foreground" : status === "offline" ? "border-destructive/40 text-destructive" : "border-warning/40 text-warning",
      )}
    >
      <span className="relative flex size-2">
        {!ok && <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60" />}
        <span className={cn("relative inline-flex size-2 rounded-full", ok ? "bg-success" : "bg-current")} />
      </span>
      {!compact && label}
      <span className="sr-only">{compact ? label : ""}</span>
    </span>
  );

  return compact ? <Hint label={label}>{content}</Hint> : content;
}

export function ConnectionBanner() {
  const { status } = useSocket();
  if (status === "connected" || status === "connecting") return null;
  return (
    <div
      role="alert"
      className={cn(
        "flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-medium md:hidden",
        status === "offline" ? "bg-destructive/10 text-destructive" : "bg-warning/15 text-warning",
      )}
    >
      {status === "offline" ? <WifiOff className="size-3.5" /> : <Wifi className="size-3.5 animate-pulse" />}
      {status === "offline" ? "You're offline — messages will send when you reconnect" : "Reconnecting…"}
    </div>
  );
}
