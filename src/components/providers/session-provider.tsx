"use client";

import { createContext, useContext, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, UNAUTHORIZED_EVENT } from "@/lib/client/api";
import { queryKeys } from "@/lib/client/query-keys";
import { disconnectSocket } from "@/lib/client/socket";
import { clearE2EECaches } from "@/lib/e2ee/client";
import { resetE2EE } from "@/lib/e2ee/keystore";
import type { CurrentUser } from "@/types";

const SessionContext = createContext<CurrentUser | null>(null);

/**
 * Holds the signed-in user (validated server-side by the dashboard layout).
 * Any 401 from the API or the socket ends the session client-side.
 */
export function SessionProvider({ user, children }: { user: CurrentUser; children: React.ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: queryKeys.me,
    queryFn: () => api<{ user: CurrentUser }>("/api/auth/me").then((r) => r.user),
    initialData: user,
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    const onUnauthorized = () => {
      clearE2EECaches();
      resetE2EE();
      disconnectSocket();
      queryClient.clear();
      router.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [queryClient, router]);

  return <SessionContext value={data ?? user}>{children}</SessionContext>;
}

export function useCurrentUser(): CurrentUser {
  const user = useContext(SessionContext);
  if (!user) throw new Error("useCurrentUser must be used inside SessionProvider");
  return user;
}
