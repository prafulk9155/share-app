"use client";

// Aceternity UI — Stateful Button (https://ui.aceternity.com/components/stateful-button)
// Adapted to be driven by a `status` prop so it works with form submissions
// (react-hook-form) instead of wrapping onClick.
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

export type ButtonStatus = "idle" | "loading" | "success";

interface StatefulButtonProps extends Omit<React.ComponentProps<"button">, "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart" | "onAnimationEnd"> {
  status?: ButtonStatus;
  loadingText?: string;
}

export function StatefulButton({ className, children, status = "idle", loadingText, disabled, ...props }: StatefulButtonProps) {
  return (
    <motion.button
      layout
      aria-busy={status === "loading"}
      disabled={disabled || status === "loading"}
      className={cn(
        "flex h-10 w-full min-w-[120px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground ring-offset-2 ring-offset-background transition duration-200 hover:ring-2 hover:ring-primary disabled:cursor-not-allowed disabled:opacity-80",
        className,
      )}
      {...props}
    >
      <motion.div layout className="flex items-center gap-2">
        <AnimatePresence initial={false} mode="popLayout">
          {status === "loading" && (
            <motion.svg
              key="loader"
              initial={{ scale: 0, width: 0 }}
              animate={{ scale: 1, width: 20, rotate: 360 }}
              exit={{ scale: 0, width: 0 }}
              transition={{ rotate: { duration: 0.6, repeat: Infinity, ease: "linear" }, default: { duration: 0.2 } }}
              xmlns="http://www.w3.org/2000/svg"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path stroke="none" d="M0 0h24v24H0z" fill="none" />
              <path d="M12 3a9 9 0 1 0 9 9" />
            </motion.svg>
          )}
          {status === "success" && (
            <motion.svg
              key="check"
              initial={{ scale: 0, width: 0 }}
              animate={{ scale: 1, width: 20 }}
              exit={{ scale: 0, width: 0 }}
              transition={{ duration: 0.2 }}
              xmlns="http://www.w3.org/2000/svg"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path stroke="none" d="M0 0h24v24H0z" fill="none" />
              <path d="M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" />
              <path d="M9 12l2 2l4 -4" />
            </motion.svg>
          )}
        </AnimatePresence>
        <motion.span layout>{status === "loading" && loadingText ? loadingText : children}</motion.span>
      </motion.div>
    </motion.button>
  );
}
