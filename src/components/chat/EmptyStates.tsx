"use client";

import { motion } from "motion/react";
import { AtSign, Lock, MessageCircle, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function Float({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className="relative mx-auto mb-5 flex size-16 items-center justify-center rounded-2xl border border-border bg-panel shadow-[var(--shadow-panel)]"
    >
      {children}
    </motion.div>
  );
}

/** Center pane when no conversation is selected (desktop). */
export function NoConversationSelected({ onFindSomeone }: { onFindSomeone: () => void }) {
  return (
    <div className="relative flex h-full flex-1 items-center justify-center overflow-hidden bg-chat-surface p-8">
      {/* Static glow: this pane can stay open all day, so nothing animates continuously. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,color-mix(in_oklch,var(--primary)_14%,transparent),transparent)]"
      />
      <div className="relative max-w-sm text-center">
        <Float>
          <MessageCircle className="size-7 text-primary" />
        </Float>
        <h2 className="text-xl font-semibold tracking-tight">Start a conversation</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Search for anyone by their @username and start talking right away — no requests, no waiting.
        </p>
        <Button className="mt-6" onClick={onFindSomeone}>
          <AtSign /> Find someone
        </Button>
      </div>
    </div>
  );
}

export function NoConversations({ className }: { className?: string }) {
  return (
    <div className={cn("px-6 py-10 text-center", className)}>
      <Float>
        <MessageCircle className="size-7 text-primary" />
      </Float>
      <p className="font-medium">Start a conversation</p>
      <p className="mt-1 text-sm text-muted-foreground">Search a username above to message someone instantly.</p>
    </div>
  );
}

export function SearchHint() {
  return (
    <div className="px-6 py-8 text-center text-sm text-muted-foreground">
      <AtSign className="mx-auto mb-2 size-5 text-primary" />
      <p className="font-medium text-foreground">Find someone by username</p>
      <p className="mt-1">Type an @username to start chatting.</p>
    </div>
  );
}

export function NoUserFound({ query }: { query: string }) {
  return (
    <div className="px-6 py-6 text-center text-sm text-muted-foreground">
      <SearchX className="mx-auto mb-2 size-5" />
      <p className="font-medium text-foreground">No user found</p>
      <p className="mt-1">Nobody goes by @{query} — check the spelling.</p>
    </div>
  );
}

/** Empty conversation: invite the first message. */
export function SayHello({ name, onWave, disabled }: { name: string; onWave: () => void; disabled?: boolean }) {
  return (
    <div className="flex h-full flex-col items-center justify-center p-8 text-center">
      <motion.button
        type="button"
        disabled={disabled}
        onClick={onWave}
        aria-label={`Wave at ${name}`}
        className="mb-4 text-6xl disabled:cursor-not-allowed"
        initial={{ rotate: 0 }}
        animate={{ rotate: [0, 18, -8, 18, 0] }}
        transition={{ duration: 1.4, repeat: 1, repeatDelay: 1.2, ease: "easeInOut" }}
        whileHover={{ scale: 1.1 }}
      >
        👋
      </motion.button>
      <p className="text-lg font-semibold">Say hello 👋</p>
      <p className="mt-1 max-w-xs text-sm text-muted-foreground">
        {disabled ? `You can message ${name} once the chat request is accepted.` : `This is the beginning of your conversation with ${name}. Tap the wave to say hi.`}
      </p>
      <p className="mt-4 flex max-w-xs items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
        <Lock className="size-3" /> Messages and files are end-to-end encrypted
      </p>
    </div>
  );
}
