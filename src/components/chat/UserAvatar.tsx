"use client";

import { useState } from "react";
import { hueFor, initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PresenceStatus } from "@/types";

const SIZES = {
  xs: "size-6 text-[10px]",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-12 text-base",
  xl: "size-24 text-2xl",
} as const;

const DOT_SIZES = {
  xs: "size-2 ring-[1.5px]",
  sm: "size-2.5 ring-2",
  md: "size-3 ring-2",
  lg: "size-3.5 ring-2",
  xl: "size-5 ring-[3px]",
} as const;

export function PresenceDot({ status, size = "md", className }: { status: PresenceStatus; size?: keyof typeof DOT_SIZES; className?: string }) {
  if (status === "offline") return null;
  return (
    <span
      aria-hidden
      className={cn(
        "absolute right-0 bottom-0 block rounded-full ring-background",
        status === "online" ? "bg-success" : "bg-warning",
        DOT_SIZES[size],
        className,
      )}
    />
  );
}

export function UserAvatar({
  user,
  size = "md",
  status,
  className,
}: {
  user: { id: string; name: string; avatarUrl: string | null };
  size?: keyof typeof SIZES;
  status?: PresenceStatus | null;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const hue = hueFor(user.id);
  const showImage = user.avatarUrl && !failed;

  return (
    <span className={cn("relative inline-flex shrink-0", className)}>
      <span
        className={cn("inline-flex items-center justify-center overflow-hidden rounded-full font-semibold select-none", SIZES[size])}
        style={showImage ? undefined : { background: `oklch(0.72 0.12 ${hue})`, color: `oklch(0.25 0.06 ${hue})` }}
      >
        {showImage ? (
          // eslint-disable-next-line @next/next/no-img-element -- authenticated, signed URL
          <img src={user.avatarUrl!} alt="" className="size-full object-cover" loading="lazy" decoding="async" onError={() => setFailed(true)} />
        ) : (
          <span aria-hidden>{initials(user.name)}</span>
        )}
      </span>
      {status && <PresenceDot status={status} size={size} />}
      <span className="sr-only">{user.name}</span>
    </span>
  );
}
