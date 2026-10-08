"use client";

import { AnimatePresence, motion } from "motion/react";

export function TypingDots() {
  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-1.5 rounded-full bg-muted-foreground"
          animate={{ y: [0, -3, 0], opacity: [0.5, 1, 0.5] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }}
        />
      ))}
    </span>
  );
}

/** "Rahul is typing…" bubble shown at the bottom of the message list. */
export function TypingIndicator({ name, visible }: { name: string; visible: boolean }) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.15 }}
          className="flex items-center gap-2 px-4 pb-2"
          role="status"
          aria-live="polite"
        >
          <span className="inline-flex items-center rounded-2xl rounded-bl-md bg-bubble-theirs px-3 py-2.5">
            <TypingDots />
          </span>
          <span className="text-xs text-muted-foreground">{name} is typing…</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
