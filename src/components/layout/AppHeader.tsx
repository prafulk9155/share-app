"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { LogOut, Menu, MessageCircle, Newspaper, Search, Settings, Shield, UserRound } from "lucide-react";
import { focusSearch } from "@/components/chat/UserSearch";
import { UserAvatar } from "@/components/chat/UserAvatar";
import { useCurrentUser } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { MobileSidebar, Sidebar, SidebarLink } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { ConnectionStatus } from "./ConnectionStatus";
import { Logo } from "./Logo";
import { NotificationBell } from "./NotificationBell";
import { ThemeToggle } from "./ThemeToggle";
import { UserMenu, useSignOut } from "./UserMenu";

const NAV = [
  { label: "Chats", href: "/chat", icon: <MessageCircle className="size-5 shrink-0" /> },
  { label: "Feed", href: "/feed", icon: <Newspaper className="size-5 shrink-0" /> },
  { label: "Profile", href: "/profile", icon: <UserRound className="size-5 shrink-0" /> },
  { label: "Settings", href: "/settings", icon: <Settings className="size-5 shrink-0" /> },
  { label: "Security", href: "/settings/security", icon: <Shield className="size-5 shrink-0" /> },
];

export function AppHeader({ className }: { className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useCurrentUser();
  const signOut = useSignOut();
  const [menuOpen, setMenuOpen] = useState(false);

  const openSearch = () => {
    if (!pathname.startsWith("/chat")) router.push("/chat");
    // On mobile inside a conversation the list is hidden; go back to it.
    else if (pathname !== "/chat" && window.matchMedia("(max-width: 767px)").matches) router.push("/chat");
    setTimeout(focusSearch, 50);
  };

  // Ctrl/⌘ + K focuses the people search from anywhere in the app.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <header className={cn("glass z-20 flex h-14 shrink-0 items-center gap-2 border-b border-border px-3 sm:px-4", className)}>
      <Sidebar open={menuOpen} setOpen={setMenuOpen} animate={false}>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" onClick={() => setMenuOpen(true)}>
          <Menu className="size-5" />
        </Button>
        <MobileSidebar title={<Logo href="/chat" />}>
          <div className="mb-6 flex items-center gap-3 rounded-xl border border-border p-3">
            <UserAvatar user={user} size="md" />
            <div className="min-w-0">
              <p className="truncate font-semibold">{user.name}</p>
              <p className="truncate text-sm text-muted-foreground">@{user.username}</p>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            {NAV.map((link) => (
              <SidebarLink key={link.href} link={link} active={pathname === link.href} onNavigate={() => setMenuOpen(false)} />
            ))}
          </div>
          <div className="mt-auto flex items-center justify-between border-t border-border pt-4">
            <ConnectionStatus />
            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => void signOut()}>
              <LogOut /> Sign out
            </Button>
          </div>
        </MobileSidebar>
      </Sidebar>

      <Logo href="/chat" />

      <nav aria-label="Main" className="ml-2 hidden items-center gap-1 md:flex">
        {NAV.slice(0, 2).map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <button
        type="button"
        onClick={openSearch}
        className="mx-auto hidden h-9 w-full max-w-sm items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 text-sm text-muted-foreground transition hover:bg-muted md:flex"
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">Search people…</span>
        <kbd className="rounded border border-border bg-background px-1.5 font-mono text-[10px]">Ctrl K</kbd>
      </button>

      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <div className="hidden sm:block">
          <ConnectionStatus />
        </div>
        <div className="sm:hidden">
          <ConnectionStatus compact />
        </div>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Search people" onClick={openSearch}>
          <Search className="size-5" />
        </Button>
        <ThemeToggle />
        <NotificationBell />
        <UserMenu />
      </div>
    </header>
  );
}
