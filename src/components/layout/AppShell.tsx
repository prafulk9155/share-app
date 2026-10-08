"use client";

import { useEffect } from "react";
import { useParams } from "next/navigation";
import { useCurrentUser } from "@/components/providers/session-provider";
import { useTotalUnread } from "@/hooks/useConversations";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { useSocket } from "@/hooks/useSocket";
import { AWAY_AFTER_MS, APP_NAME } from "@/lib/constants";
import { initE2EE } from "@/lib/e2ee/keystore";
import { cn } from "@/lib/utils";
import { AppHeader } from "./AppHeader";
import { ConnectionBanner } from "./ConnectionStatus";

/** Reports "away" after inactivity or when the tab is hidden, "online" on return. */
function useAwayReporting() {
  const { socket, status } = useSocket();
  useEffect(() => {
    if (status !== "connected") return;
    let away = false;
    let timer: ReturnType<typeof setTimeout>;
    const set = (next: boolean) => {
      if (next === away) return;
      away = next;
      socket.emit("presence:set", { status: next ? "away" : "online" });
    };
    const activity = () => {
      if (document.visibilityState === "visible") set(false);
      clearTimeout(timer);
      timer = setTimeout(() => set(true), AWAY_AFTER_MS);
    };
    const visibility = () => (document.visibilityState === "hidden" ? set(true) : activity());
    const events = ["pointerdown", "keydown", "focus"] as const;
    events.forEach((e) => window.addEventListener(e, activity, { passive: true }));
    document.addEventListener("visibilitychange", visibility);
    activity();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, activity));
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [socket, status]);
}

/** Loads this user's encryption keys (and whether this device is unlocked). */
function useE2EEInit() {
  const { id } = useCurrentUser();
  useEffect(() => {
    void initE2EE(id);
  }, [id]);
}

function useUnreadTitle() {
  const unread = useTotalUnread();
  useEffect(() => {
    document.title = unread > 0 ? `(${unread}) ${APP_NAME}` : APP_NAME;
  }, [unread]);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  useE2EEInit();
  useRealtimeSync();
  useAwayReporting();
  useUnreadTitle();
  const params = useParams<{ conversationId?: string }>();
  const inConversation = Boolean(params.conversationId);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      {/* On phones the conversation header replaces the app header. */}
      <AppHeader className={cn(inConversation && "hidden md:flex")} />
      <ConnectionBanner />
      <div className="flex min-h-0 flex-1">{children}</div>
    </div>
  );
}
