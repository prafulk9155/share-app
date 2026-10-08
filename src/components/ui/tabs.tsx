"use client";

// Aceternity UI — Tabs (https://ui.aceternity.com/components/tabs)
// Adapted: the animated "pill" tab bar as a controlled component. The 3D
// stacked-card content effect is dropped — content swaps with a short fade,
// which suits dense app panels better.
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

export interface AnimatedTab {
  value: string;
  title: React.ReactNode;
}

export function AnimatedTabs({
  tabs,
  value,
  onValueChange,
  layoutId = "tab-pill",
  className,
  tabClassName,
}: {
  tabs: AnimatedTab[];
  value: string;
  onValueChange: (value: string) => void;
  layoutId?: string;
  className?: string;
  tabClassName?: string;
}) {
  return (
    <div role="tablist" className={cn("relative flex w-full flex-row items-center gap-1 overflow-x-auto no-visible-scrollbar", className)}>
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <button
            key={tab.value}
            role="tab"
            aria-selected={active}
            onClick={() => onValueChange(tab.value)}
            className={cn(
              "relative rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              tabClassName,
            )}
          >
            {active && (
              <motion.div
                layoutId={layoutId}
                transition={{ type: "spring", bounce: 0.25, duration: 0.5 }}
                className="absolute inset-0 rounded-full bg-muted ring-1 ring-border"
              />
            )}
            <span className="relative block">{tab.title}</span>
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({ value, children, className }: { value: string; children: React.ReactNode; className?: string }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={value}
        role="tabpanel"
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.15 }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
