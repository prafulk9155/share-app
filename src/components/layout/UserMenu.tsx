"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Settings, Shield, UserRound } from "lucide-react";
import { UserAvatar } from "@/components/chat/UserAvatar";
import { useCurrentUser } from "@/components/providers/session-provider";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/client/api";
import { disconnectSocket } from "@/lib/client/socket";
import { clearE2EECaches } from "@/lib/e2ee/client";
import { forgetDevice, resetE2EE } from "@/lib/e2ee/keystore";

export function useSignOut() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } finally {
      // Signing out removes the unlocked key from this device.
      await forgetDevice();
      clearE2EECaches();
      resetE2EE();
      disconnectSocket();
      queryClient.clear();
      router.replace("/login");
      router.refresh();
    }
  };
}

export function UserMenu() {
  const user = useCurrentUser();
  const signOut = useSignOut();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Account menu" className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
          <UserAvatar user={user} size="sm" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-foreground">
          <span className="block truncate text-sm font-semibold">{user.name}</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">@{user.username}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/profile">
            <UserRound /> Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Settings /> Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings/security">
            <Shield /> Security
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => void signOut()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
