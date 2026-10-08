"use client";

import { LoaderOne } from "@/components/ui/loader";
import { LogoMark } from "./Logo";

export function AppLoading({ label = "Loading your chats…" }: { label?: string }) {
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-6 bg-background" role="status" aria-live="polite">
      <LogoMark className="size-10" />
      <LoaderOne />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
