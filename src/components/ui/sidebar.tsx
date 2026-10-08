"use client";

// Aceternity UI — Sidebar (https://ui.aceternity.com/components/sidebar)
// Adapted: Next.js <Link>, lucide icons, controlled mobile drawer with a
// backdrop, Escape-to-close and focus-friendly buttons. The desktop variant
// is used as a static navigation column (animate={false}).
import React, { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SidebarLinkItem {
  label: string;
  href: string;
  icon: React.ReactNode;
}

interface SidebarContextProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  animate: boolean;
}

const SidebarContext = createContext<SidebarContextProps | undefined>(undefined);

export function useSidebar() {
  const context = useContext(SidebarContext);
  if (!context) throw new Error("useSidebar must be used within a SidebarProvider");
  return context;
}

export function Sidebar({
  children,
  open: openProp,
  setOpen: setOpenProp,
  animate = true,
}: {
  children: React.ReactNode;
  open?: boolean;
  setOpen?: (open: boolean) => void;
  animate?: boolean;
}) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = setOpenProp ?? setOpenState;
  return <SidebarContext.Provider value={{ open, setOpen, animate }}>{children}</SidebarContext.Provider>;
}

export function DesktopSidebar({ className, children, ...props }: React.ComponentProps<typeof motion.div>) {
  const { open, setOpen, animate } = useSidebar();
  return (
    <motion.div
      className={cn("hidden h-full w-[260px] shrink-0 flex-col px-3 py-4 md:flex", className)}
      animate={{ width: animate ? (open ? "260px" : "60px") : "260px" }}
      onMouseEnter={() => animate && setOpen(true)}
      onMouseLeave={() => animate && setOpen(false)}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/** Slide-in drawer for small screens. */
export function MobileSidebar({ className, children, title }: { className?: string; children: React.ReactNode; title?: React.ReactNode }) {
  const { open, setOpen } = useSidebar();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-[90] bg-black/40 md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
          />
          <motion.nav
            initial={{ x: "-100%", opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: "-100%", opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className={cn(
              "fixed inset-y-0 left-0 z-[100] flex w-[min(20rem,85vw)] flex-col justify-between border-r border-border bg-background p-6 md:hidden",
              className,
            )}
          >
            <div className="mb-6 flex items-center justify-between">
              {title}
              <button
                type="button"
                aria-label="Close menu"
                className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                onClick={() => setOpen(false)}
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="flex flex-1 flex-col">{children}</div>
          </motion.nav>
        </>
      )}
    </AnimatePresence>
  );
}

export function SidebarLink({
  link,
  active,
  className,
  onNavigate,
}: {
  link: SidebarLinkItem;
  active?: boolean;
  className?: string;
  onNavigate?: () => void;
}) {
  const { open, animate } = useSidebar();
  return (
    <Link
      href={link.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group/sidebar flex items-center justify-start gap-3 rounded-lg px-2 py-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        active && "bg-accent text-foreground",
        className,
      )}
    >
      {link.icon}
      <motion.span
        animate={{
          display: animate ? (open ? "inline-block" : "none") : "inline-block",
          opacity: animate ? (open ? 1 : 0) : 1,
        }}
        className="inline-block !m-0 !p-0 text-sm whitespace-pre transition duration-150 group-hover/sidebar:translate-x-1"
      >
        {link.label}
      </motion.span>
    </Link>
  );
}
