"use client";

import { BackgroundBeams } from "@/components/ui/background-beams";
import { useMediaQuery } from "@/hooks/useMediaQuery";

/** Background Beams animate ~50 gradients; only mount them where the panel is visible. */
export function DesktopBeams({ className }: { className?: string }) {
  const large = useMediaQuery("(min-width: 1024px)");
  return large ? <BackgroundBeams className={className} /> : null;
}
