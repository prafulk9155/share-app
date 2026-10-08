"use client";

import { useEffect, useState } from "react";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PresenceInfo } from "@/types";

/** "● Online" / "Away" / "Last seen 2 min ago" — re-renders every minute so the age stays current. */
export function PresenceText({ presence, className, showDot = true }: { presence: PresenceInfo | null; className?: string; showDot?: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (presence?.status !== "offline") return;
    const timer = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, [presence?.status]);

  if (!presence) return null;

  if (presence.status === "online" || presence.status === "away") {
    return (
      <span className={cn("inline-flex items-center gap-1.5", className)}>
        {showDot && <span aria-hidden className={cn("size-2 rounded-full", presence.status === "online" ? "bg-success" : "bg-warning")} />}
        {presence.status === "online" ? "Online" : "Away"}
      </span>
    );
  }
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      {showDot && <span aria-hidden className="size-2 rounded-full border border-muted-foreground/60" />}
      {presence.lastSeenAt ? `Last seen ${formatRelative(presence.lastSeenAt)}` : "Offline"}
    </span>
  );
}
