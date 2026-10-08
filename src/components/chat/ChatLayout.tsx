"use client";

import { useParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { ConversationSidebar } from "./ConversationSidebar";

/**
 * Desktop: sidebar | conversation | details (details handled by the view).
 * Tablet: sidebar | conversation. Mobile: one pane at a time.
 */
export function ChatLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ conversationId?: string }>();
  const activeId = params.conversationId ?? null;

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <aside
        className={cn(
          "min-h-0 w-full shrink-0 border-r border-border bg-panel md:w-80 lg:w-[22rem]",
          activeId ? "hidden md:block" : "block",
        )}
      >
        <ConversationSidebar activeId={activeId} />
      </aside>
      <main className={cn("relative min-h-0 min-w-0 flex-1", activeId ? "flex" : "hidden md:flex")}>{children}</main>
    </div>
  );
}
