import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { AppLoading } from "@/components/layout/AppLoading";
import { SessionProvider } from "@/components/providers/session-provider";
import { SocketProvider } from "@/components/providers/socket-provider";
import { getCurrentUser } from "@/lib/auth/current-user";

/** Everything below requires a valid session, checked on the server. */
async function AuthenticatedApp({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?session=expired");
  return (
    <SessionProvider user={user}>
      <SocketProvider>
        <AppShell>{children}</AppShell>
      </SocketProvider>
    </SessionProvider>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<AppLoading />}>
      <AuthenticatedApp>{children}</AuthenticatedApp>
    </Suspense>
  );
}
