"use client";

import { motion } from "motion/react";
import { CheckCheck, FileText, Paperclip, Search, SendHorizontal, Smile } from "lucide-react";
import { BackgroundGradient } from "@/components/ui/background-gradient";

const CHATS = [
  { name: "Rahul Sharma", text: "typing…", time: "now", unread: 0, online: true, active: true, typing: true },
  { name: "Ananya Iyer", text: "Sent the deck 📎", time: "10:42", unread: 2, online: true },
  { name: "John Doe", text: "You: See you tomorrow!", time: "Yesterday", unread: 0, online: false },
];

/** Static, decorative product preview for the landing page. */
export function AppPreview() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.8, duration: 0.6 }}
      className="mx-auto mt-16 max-w-4xl text-left"
      aria-hidden
    >
      <BackgroundGradient animate={false} containerClassName="rounded-[22px]" className="overflow-hidden rounded-[20px] border border-border bg-background">
        <div className="flex h-[360px] sm:h-[420px]">
          <div className="hidden w-64 shrink-0 flex-col border-r border-border bg-panel p-3 sm:flex">
            <div className="mb-3 flex h-9 items-center gap-2 rounded-lg border border-border bg-muted/60 px-3 text-xs text-muted-foreground">
              <Search className="size-3.5" /> Search people or conversations
            </div>
            {CHATS.map((c) => (
              <div key={c.name} className={`flex items-center gap-2.5 rounded-lg p-2 ${c.active ? "bg-primary-soft" : ""}`}>
                <div className="relative size-9 shrink-0 rounded-full bg-gradient-to-br from-indigo-400 to-violet-500">
                  {c.online && <span className="absolute right-0 bottom-0 size-2.5 rounded-full bg-success ring-2 ring-panel" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between text-xs">
                    <span className="truncate font-semibold">{c.name}</span>
                    <span className="text-muted-foreground">{c.time}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className={`truncate ${c.typing ? "text-primary" : "text-muted-foreground"}`}>{c.text}</span>
                    {c.unread > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">{c.unread}</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col bg-chat-surface">
            <div className="flex items-center gap-2.5 border-b border-border bg-panel px-4 py-3">
              <div className="relative size-8 rounded-full bg-gradient-to-br from-indigo-400 to-violet-500">
                <span className="absolute right-0 bottom-0 size-2.5 rounded-full bg-success ring-2 ring-panel" />
              </div>
              <div>
                <p className="text-sm font-semibold">Rahul Sharma</p>
                <p className="text-xs text-primary">typing…</p>
              </div>
            </div>
            <div className="flex flex-1 flex-col justify-end gap-2 p-4 text-sm">
              <div className="max-w-[70%] self-start rounded-2xl rounded-bl-md bg-bubble-theirs px-3 py-2">Found you by @username — that was fast!</div>
              <div className="flex max-w-[70%] items-end gap-2 self-end rounded-2xl rounded-br-md bg-bubble-mine px-3 py-2 text-bubble-mine-foreground">
                Hello Rahul 👋 <CheckCheck className="size-3.5 shrink-0 text-read-receipt" />
              </div>
              <div className="flex w-56 items-center gap-2 self-end rounded-2xl rounded-br-md bg-bubble-mine p-2 text-bubble-mine-foreground">
                <span className="flex size-8 items-center justify-center rounded-lg bg-white/15">
                  <FileText className="size-4" />
                </span>
                <span className="min-w-0 flex-1 text-xs">
                  <span className="block truncate font-medium">Q3-roadmap.pdf</span>
                  <span className="opacity-75">2.4 MB · PDF</span>
                </span>
              </div>
              <div className="flex items-center gap-1 self-start rounded-2xl bg-bubble-theirs px-3 py-2.5">
                {[0, 1, 2].map((i) => (
                  <motion.span
                    key={i}
                    className="size-1.5 rounded-full bg-muted-foreground"
                    animate={{ opacity: [0.4, 1, 0.4] }}
                    transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }}
                  />
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2 border-t border-border bg-panel p-3 text-muted-foreground">
              <Paperclip className="size-4" />
              <Smile className="size-4" />
              <div className="h-8 flex-1 rounded-full border border-border bg-background" />
              <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <SendHorizontal className="size-4" />
              </span>
            </div>
          </div>
        </div>
      </BackgroundGradient>
    </motion.div>
  );
}
