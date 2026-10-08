"use client";

import { useEffect } from "react";
import { releasePresence, retainPresence } from "@/lib/client/presence";
import { useStore } from "@/lib/client/store";
import { presenceStore } from "@/lib/client/stores";
import type { PresenceInfo } from "@/types";

/**
 * Live presence for a user. Subscribes while mounted; falls back to the
 * snapshot that came with the REST payload until the socket answers.
 */
export function usePresence(userId: string | null | undefined, fallback?: PresenceInfo | null): PresenceInfo | null {
  useEffect(() => {
    if (!userId) return;
    retainPresence(userId);
    return () => releasePresence(userId);
  }, [userId]);

  const live = useStore(presenceStore, (state) => (userId ? state[userId] : undefined));
  return live ?? fallback ?? null;
}
